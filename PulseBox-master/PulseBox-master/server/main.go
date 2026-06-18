package main

import (
	"crypto/hmac"
	"crypto/md5"
	"crypto/rand"
	"crypto/sha256"
	"crypto/tls"
	"embed"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/smtp"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

//go:embed portal.html favicon.png
var portalHTML embed.FS

const embeddedGithubToken = ""

// --- Configuration ---

type SMTPConfig struct {
	Host     string `json:"host"`
	Port     int    `json:"port"`
	User     string `json:"user"`
	Password string `json:"password"`
	FromName string `json:"from_name"`
}

type PaymentConfig struct {
	Enabled   bool   `json:"enabled"`
	Gateway   string `json:"gateway"`
	PID       string `json:"pid"`
	Key       string `json:"key"`
	NotifyURL string `json:"notify_url"`
	ReturnURL string `json:"return_url"`
}

type UpdatePackageConfig struct {
	LatestVersion string `json:"latest_version"`
	MinVersion    string `json:"min_version"`
	ReleaseURL    string `json:"release_url"`
	DownloadURL   string `json:"download_url"`
	AssetPath     string `json:"asset_path"`
	SHA256        string `json:"sha256"`
	Size          int64  `json:"size"`
	Notes         string `json:"notes"`
}

type UpdateConfig struct {
	Enabled       bool                           `json:"enabled"`
	LatestVersion string                         `json:"latest_version"`
	MinVersion    string                         `json:"min_version"`
	ReleaseURL    string                         `json:"release_url"`
	DownloadURL   string                         `json:"download_url"`
	AssetPath     string                         `json:"asset_path"`
	SHA256        string                         `json:"sha256"`
	Size          int64                          `json:"size"`
	Notes         string                         `json:"notes"`
	GithubOwner   string                         `json:"github_owner"`
	GithubRepo    string                         `json:"github_repo"`
	GithubToken   string                         `json:"github_token"`
	GithubTag     string                         `json:"github_tag"`
	GithubProxy   string                         `json:"github_proxy"`
	SyncAll       bool                           `json:"sync_all"`
	Packages      map[string]UpdatePackageConfig `json:"packages"`
}

type Config struct {
	AdminToken       string        `json:"admin_token"`
	HMACSecret       string        `json:"hmac_secret"`
	Listen           string        `json:"listen"`
	AllowedOrigin    string        `json:"allowed_origin"`
	DataDir          string        `json:"data_dir"`
	TrialDurationHrs int           `json:"trial_duration_hours"`
	GracePeriodHrs   int           `json:"grace_period_hours"`
	RequireQQBinding bool          `json:"require_qq_binding"`
	SMTP             SMTPConfig    `json:"smtp"`
	Payment          PaymentConfig `json:"payment"`
	Update           UpdateConfig  `json:"update"`
}


func loadConfig(path string) *Config {
	cfg := &Config{
		AdminToken:       "change-me",
		HMACSecret:       "change-me",
		Listen:           ":8787",
		AllowedOrigin:    "https://example.com",
		DataDir:          "./data",
		TrialDurationHrs: 48,
		GracePeriodHrs:   2,
		RequireQQBinding: false,
		SMTP: SMTPConfig{
			Host:     "smtp.example.com",
			Port:     465,
			FromName: "PulseBox",
		},
		Payment: PaymentConfig{
			Gateway: "https://example.com",
		},
		Update: UpdateConfig{
			Enabled:     true,
			ReleaseURL:  "",
			GithubOwner:   "your-username",
			GithubRepo:    "your-repo",
			GithubToken:   embeddedGithubToken,
			GithubTag:     "latest",
			GithubProxy:   "",
			SyncAll:       true,
			Packages: map[string]UpdatePackageConfig{
				"p5":  {AssetPath: "updates/PulseBox-p5.amr"},
				"a6p": {AssetPath: "updates/PulseBox-a6p.amr"},
				"s6p": {AssetPath: "updates/PulseBox-s6p.amr"},
				"x5":  {AssetPath: "updates/PulseBox-x5.amr"},
				"x7":  {AssetPath: "updates/PulseBox-x7.amr"},
			},
		},
	}
	data, err := os.ReadFile(path)
	if err != nil {
		log.Printf("[config] %s not found, using defaults: %v", path, err)
		return cfg
	}
	if err := json.Unmarshal(data, cfg); err != nil {
		log.Printf("[config] parse error: %v, using defaults", err)
		return cfg
	}
	if cfg.Update.GithubToken == "" {
		cfg.Update.GithubToken = embeddedGithubToken
	}
	if v := os.Getenv("GITHUB_TOKEN"); v != "" {
		cfg.Update.GithubToken = v
	}
	log.Printf("[config] loaded from %s", path)
	return cfg
}

var cfg *Config

// --- Rate Limiter ---

type RateLimiter struct {
	mu       sync.Mutex
	attempts map[string][]time.Time
}

func NewRateLimiter() *RateLimiter {
	rl := &RateLimiter{attempts: make(map[string][]time.Time)}
	go func() {
		for range time.Tick(5 * time.Minute) {
			rl.mu.Lock()
			for k, v := range rl.attempts {
				var fresh []time.Time
				for _, t := range v {
					if time.Since(t) < 30*time.Minute {
						fresh = append(fresh, t)
					}
				}
				if len(fresh) == 0 {
					delete(rl.attempts, k)
				} else {
					rl.attempts[k] = fresh
				}
			}
			rl.mu.Unlock()
		}
	}()
	return rl
}

func (rl *RateLimiter) Check(key string, window time.Duration, max int) (remaining int, retryAfter time.Duration) {
	rl.mu.Lock()
	defer rl.mu.Unlock()
	now := time.Now()
	var recent []time.Time
	for _, t := range rl.attempts[key] {
		if now.Sub(t) < window {
			recent = append(recent, t)
		}
	}
	rl.attempts[key] = recent
	if len(recent) >= max {
		oldest := recent[0]
		return 0, window - now.Sub(oldest)
	}
	return max - len(recent), 0
}

func (rl *RateLimiter) Record(key string) {
	rl.mu.Lock()
	defer rl.mu.Unlock()
	rl.attempts[key] = append(rl.attempts[key], time.Now())
}

// --- Database ---

type DB struct {
	mu        sync.RWMutex
	dir       string
	devices   map[string]*DeviceRecord
	licenses  map[string]*LicenseRecord
	sidMap    map[string]string
	trials    map[string]int64
	banned    map[string]int64
	payments  map[string]*PaymentOrder
	veriCodes map[string]*VeriCode
	sessions  map[string]*Session
	qqDevices map[string][]string
}

type DeviceRecord struct {
	DeviceID       string `json:"device_id"`
	LicenseKey     string `json:"license_key,omitempty"`
	LastLicenseKey string `json:"last_license_key,omitempty"`
	ActivatedAt    int64  `json:"activated_at,omitempty"`
	BoundQQ        string `json:"bound_qq,omitempty"`
	RegisteredAt   int64  `json:"registered_at,omitempty"`
}

type LicenseRecord struct {
	Key          string   `json:"key"`
	PlanName     string   `json:"plan_name,omitempty"`
	DurationDays int      `json:"duration_days"`
	MaxDevices   int      `json:"max_devices"`
	MaxSwaps     int      `json:"max_swaps"`
	SwapCount    int      `json:"swap_count"`
	ExpiresAt    int64    `json:"expires_at"`
	Devices      []string `json:"devices"`
	CreatedAt    int64    `json:"created_at"`
	Revoked      bool     `json:"revoked"`
}

type PaymentOrder struct {
	OutTradeNo string `json:"out_trade_no"`
	TradeNo    string `json:"trade_no,omitempty"`
	DeviceID   string `json:"device_id"`
	ShortID    string `json:"short_id"`
	PlanName   string `json:"plan_name"`
	PayType    string `json:"pay_type"`
	Money      string `json:"money"`
	Status     string `json:"status"`
	LicenseKey string `json:"license_key,omitempty"`
	CreatedAt  int64  `json:"created_at"`
	PaidAt     int64  `json:"paid_at,omitempty"`
}

type VeriCode struct {
	Code      string `json:"code"`
	ExpiresAt int64  `json:"expires_at"`
}

type Session struct {
	QQ        string `json:"qq"`
	ExpiresAt int64  `json:"expires_at"`
}

func NewDB(dir string) (*DB, error) {
	db := &DB{
		dir:       dir,
		devices:   make(map[string]*DeviceRecord),
		licenses:  make(map[string]*LicenseRecord),
		sidMap:    make(map[string]string),
		trials:    make(map[string]int64),
		banned:    make(map[string]int64),
		payments:  make(map[string]*PaymentOrder),
		veriCodes: make(map[string]*VeriCode),
		sessions:  make(map[string]*Session),
		qqDevices: make(map[string][]string),
	}
	if err := os.MkdirAll(dir, 0755); err != nil {
		return nil, err
	}
	db.loadAll()
	return db, nil
}

func (db *DB) loadAll() {
	db.mu.Lock()
	defer db.mu.Unlock()
	loadJSON(db.dir, "devices.json", &db.devices)
	loadJSON(db.dir, "licenses.json", &db.licenses)
	loadJSON(db.dir, "sid_map.json", &db.sidMap)
	loadJSON(db.dir, "trials.json", &db.trials)
	loadJSON(db.dir, "banned.json", &db.banned)
	loadJSON(db.dir, "payments.json", &db.payments)
	loadJSON(db.dir, "qq_devices.json", &db.qqDevices)
}

func loadJSON(dir, name string, v interface{}) {
	data, err := os.ReadFile(filepath.Join(dir, name))
	if err != nil {
		return
	}
	json.Unmarshal(data, v)
}

func saveJSON(dir, name string, v interface{}) {
	data, err := json.MarshalIndent(v, "", "  ")
	if err != nil {
		log.Printf("[db] save %s error: %v", name, err)
		return
	}
	os.WriteFile(filepath.Join(dir, name), data, 0644)
}

func (db *DB) saveDevices()   { saveJSON(db.dir, "devices.json", db.devices) }
func (db *DB) saveLicenses()  { saveJSON(db.dir, "licenses.json", db.licenses) }
func (db *DB) saveSidMap()    { saveJSON(db.dir, "sid_map.json", db.sidMap) }
func (db *DB) saveTrials()    { saveJSON(db.dir, "trials.json", db.trials) }
func (db *DB) saveBanned()    { saveJSON(db.dir, "banned.json", db.banned) }
func (db *DB) savePayments()  { saveJSON(db.dir, "payments.json", db.payments) }
func (db *DB) saveQQDevices() { saveJSON(db.dir, "qq_devices.json", db.qqDevices) }

func (db *DB) GetDevice(id string) *DeviceRecord {
	db.mu.RLock()
	defer db.mu.RUnlock()
	d := db.devices[id]
	if d == nil {
		return nil
	}
	cp := *d
	return &cp
}

func (db *DB) PutDevice(d *DeviceRecord) {
	db.mu.Lock()
	defer db.mu.Unlock()
	db.devices[d.DeviceID] = d
	db.saveDevices()
}

func (db *DB) DeleteDevice(id string) {
	db.mu.Lock()
	defer db.mu.Unlock()
	delete(db.devices, id)
	db.saveDevices()
}

func (db *DB) GetLicense(key string) *LicenseRecord {
	db.mu.RLock()
	defer db.mu.RUnlock()
	l := db.licenses[key]
	if l == nil {
		return nil
	}
	cp := *l
	cp.Devices = make([]string, len(l.Devices))
	copy(cp.Devices, l.Devices)
	return &cp
}

func (db *DB) PutLicense(l *LicenseRecord) {
	db.mu.Lock()
	defer db.mu.Unlock()
	db.licenses[l.Key] = l
	db.saveLicenses()
}

func (db *DB) ListLicenses() []*LicenseRecord {
	db.mu.RLock()
	defer db.mu.RUnlock()
	var r []*LicenseRecord
	for _, l := range db.licenses {
		cp := *l
		cp.Devices = make([]string, len(l.Devices))
		copy(cp.Devices, l.Devices)
		r = append(r, &cp)
	}
	return r
}

func (db *DB) ListDevices() []*DeviceRecord {
	db.mu.RLock()
	defer db.mu.RUnlock()
	var r []*DeviceRecord
	for _, d := range db.devices {
		cp := *d
		r = append(r, &cp)
	}
	return r
}

func (db *DB) PutPayment(p *PaymentOrder) {
	db.mu.Lock()
	defer db.mu.Unlock()
	db.payments[p.OutTradeNo] = p
	db.savePayments()
}

func (db *DB) GetPayment(outTradeNo string) *PaymentOrder {
	db.mu.RLock()
	defer db.mu.RUnlock()
	p := db.payments[outTradeNo]
	if p == nil {
		return nil
	}
	cp := *p
	return &cp
}

func (db *DB) DeletePayment(outTradeNo string) {
	db.mu.Lock()
	defer db.mu.Unlock()
	delete(db.payments, outTradeNo)
	db.savePayments()
}

func (db *DB) CleanupPendingPayments(maxAge time.Duration) int {
	db.mu.Lock()
	defer db.mu.Unlock()
	cutoff := time.Now().Add(-maxAge).UnixMilli()
	removed := 0
	for key, p := range db.payments {
		if p.Status != "paid" && p.CreatedAt < cutoff {
			delete(db.payments, key)
			removed++
		}
	}
	if removed > 0 {
		db.savePayments()
	}
	return removed
}

func (db *DB) ListPayments() []*PaymentOrder {
	db.mu.RLock()
	defer db.mu.RUnlock()
	var r []*PaymentOrder
	for _, p := range db.payments {
		cp := *p
		r = append(r, &cp)
	}
	return r
}

func (db *DB) ResolveShortID(sid string) string {
	db.mu.RLock()
	defer db.mu.RUnlock()
	return db.sidMap[sid]
}

func (db *DB) SetShortIDMapping(sid, fullID string) {
	db.mu.Lock()
	defer db.mu.Unlock()
	db.sidMap[sid] = fullID
	db.saveSidMap()
}

// --- Trial tracking (server-side) ---

func (db *DB) GetTrialStart(deviceID string) int64 {
	db.mu.RLock()
	defer db.mu.RUnlock()
	if t, ok := db.trials[deviceID]; ok && t > 0 {
		return t
	}
	return 0
}

func (db *DB) SetTrialStart(deviceID string, ts int64) {
	db.mu.Lock()
	defer db.mu.Unlock()
	if _, ok := db.trials[deviceID]; !ok {
		db.trials[deviceID] = ts
		db.saveTrials()
	}
}

// --- Ban system ---

func (db *DB) IsBanned(deviceID string) bool {
	db.mu.RLock()
	defer db.mu.RUnlock()
	t, ok := db.banned[deviceID]
	return ok && t > 0
}

func (db *DB) BanDevice(deviceID string) {
	db.mu.Lock()
	defer db.mu.Unlock()
	db.banned[deviceID] = time.Now().UnixMilli()
	db.saveBanned()
}

func (db *DB) UnbanDevice(deviceID string) {
	db.mu.Lock()
	defer db.mu.Unlock()
	delete(db.banned, deviceID)
	db.saveBanned()
}

func (db *DB) ListBanned() map[string]int64 {
	db.mu.RLock()
	defer db.mu.RUnlock()
	r := make(map[string]int64)
	for k, v := range db.banned {
		r[k] = v
	}
	return r
}

// --- QQ binding ---

func (db *DB) BindQQ(deviceID, qq string) {
	db.mu.Lock()
	defer db.mu.Unlock()
	dev := db.devices[deviceID]
	if dev != nil {
		dev.BoundQQ = qq
		db.saveDevices()
	}
	// update qq -> devices mapping
	devs := db.qqDevices[qq]
	for _, d := range devs {
		if d == deviceID {
			goto done
		}
	}
	devs = append(devs, deviceID)
	db.qqDevices[qq] = devs
	db.saveQQDevices()
done:
}

func (db *DB) UnbindQQ(deviceID string) {
	db.mu.Lock()
	defer db.mu.Unlock()
	dev := db.devices[deviceID]
	if dev == nil {
		return
	}
	oldQQ := dev.BoundQQ
	dev.BoundQQ = ""
	db.saveDevices()
	if oldQQ != "" {
		devs := db.qqDevices[oldQQ]
		filtered := make([]string, 0, len(devs))
		for _, d := range devs {
			if d != deviceID {
				filtered = append(filtered, d)
			}
		}
		db.qqDevices[oldQQ] = filtered
		db.saveQQDevices()
	}
}

func (db *DB) GetDevicesByQQ(qq string) []string {
	db.mu.RLock()
	defer db.mu.RUnlock()
	r := make([]string, len(db.qqDevices[qq]))
	copy(r, db.qqDevices[qq])
	return r
}

// --- Verification codes ---

func (db *DB) SetVeriCode(qq, code string) {
	db.mu.Lock()
	defer db.mu.Unlock()
	db.veriCodes[qq] = &VeriCode{Code: code, ExpiresAt: time.Now().Add(10 * time.Minute).UnixMilli()}
}

func (db *DB) ValidateVeriCode(qq, code string) bool {
	db.mu.Lock()
	defer db.mu.Unlock()
	v, ok := db.veriCodes[qq]
	if !ok {
		return false
	}
	if time.Now().UnixMilli() > v.ExpiresAt {
		delete(db.veriCodes, qq)
		return false
	}
	if v.Code != code {
		return false
	}
	delete(db.veriCodes, qq)
	return true
}

// --- Sessions ---

func (db *DB) CreateSession(qq string) string {
	db.mu.Lock()
	defer db.mu.Unlock()
	token := randomHex(16)
	db.sessions[token] = &Session{QQ: qq, ExpiresAt: time.Now().Add(7 * 24 * time.Hour).UnixMilli()}
	return token
}

func (db *DB) GetSession(token string) *Session {
	db.mu.RLock()
	defer db.mu.RUnlock()
	s, ok := db.sessions[token]
	if !ok {
		return nil
	}
	if time.Now().UnixMilli() > s.ExpiresAt {
		return nil
	}
	cp := *s
	return &cp
}

// --- Nonce store ---

type NonceStore struct {
	mu     sync.Mutex
	nonces map[string]time.Time
}

func NewNonceStore() *NonceStore {
	ns := &NonceStore{nonces: make(map[string]time.Time)}
	go func() {
		for {
			time.Sleep(1 * time.Minute)
			ns.mu.Lock()
			now := time.Now()
			for k, v := range ns.nonces {
				if now.After(v) {
					delete(ns.nonces, k)
				}
			}
			ns.mu.Unlock()
		}
	}()
	return ns
}

func (ns *NonceStore) Add(nonce string) {
	ns.mu.Lock()
	defer ns.mu.Unlock()
	ns.nonces[nonce] = time.Now().Add(5 * time.Minute)
}

func (ns *NonceStore) Validate(nonce string) bool {
	ns.mu.Lock()
	defer ns.mu.Unlock()
	expiry, ok := ns.nonces[nonce]
	if !ok || time.Now().After(expiry) {
		delete(ns.nonces, nonce)
		return false
	}
	delete(ns.nonces, nonce)
	return true
}

// --- Helpers ---

var hexRe = regexp.MustCompile(`^[a-f0-9]+$`)
var shortIDRe = regexp.MustCompile(`^[A-Z0-9]{6,7}$`)

func hexToShortID(h string) string {
	if len(h) < 8 {
		return "000000"
	}
	n, err := strconv.ParseUint(h[:8], 16, 32)
	if err != nil {
		return "000000"
	}
	s := strconv.FormatUint(n, 36)
	s = strings.ToUpper(s)
	for len(s) < 6 {
		s = "0" + s
	}
	return s
}

func signData(data string) string {
	mac := hmac.New(sha256.New, []byte(cfg.HMACSecret))
	mac.Write([]byte(data))
	return hex.EncodeToString(mac.Sum(nil))
}

func signLicensePayload(status, deviceID, licenseKey string, expiresAt int64, lastVerified int64) string {
	return signData(fmt.Sprintf("license:%s:%s:%s:%d:%d", status, deviceID, licenseKey, expiresAt, lastVerified))
}

var _pbkParts = []int{112, 98, 45, 115, 105, 103, 110, 45, 107, 101, 121, 45, 55, 56, 51, 97, 100, 52}

func clientPBK() string {
	b := make([]byte, len(_pbkParts))
	for i, v := range _pbkParts {
		b[i] = byte(v)
	}
	return string(b)
}

func requiresPBKey(path string) bool {
	return false
}

func verifyPBKey(header string) bool {
	return strings.TrimSpace(header) != ""
}

func versionParts(version string) []int {
	version = strings.TrimPrefix(strings.TrimSpace(version), "v")
	chunks := strings.Split(version, ".")
	parts := make([]int, 0, len(chunks))
	for _, chunk := range chunks {
		value, _ := strconv.Atoi(chunk)
		parts = append(parts, value)
	}
	return parts
}

func compareVersion(left, right string) int {
	leftParts := versionParts(left)
	rightParts := versionParts(right)
	maxLen := len(leftParts)
	if len(rightParts) > maxLen {
		maxLen = len(rightParts)
	}
	for i := 0; i < maxLen; i++ {
		l, r := 0, 0
		if i < len(leftParts) {
			l = leftParts[i]
		}
		if i < len(rightParts) {
			r = rightParts[i]
		}
		if l > r {
			return 1
		}
		if l < r {
			return -1
		}
	}
	return 0
}

func cleanDeviceModel(model string) string {
	model = strings.ToLower(strings.TrimSpace(model))
	model = strings.ReplaceAll(model, "_", "-")
	model = strings.ReplaceAll(model, " ", "-")
	return model
}

func resolveUpdatePackage(model string) (string, UpdatePackageConfig) {
	device := cleanDeviceModel(model)
	fallback := UpdatePackageConfig{
		LatestVersion: cfg.Update.LatestVersion,
		MinVersion:    cfg.Update.MinVersion,
		ReleaseURL:    cfg.Update.ReleaseURL,
		DownloadURL:   cfg.Update.DownloadURL,
		AssetPath:     cfg.Update.AssetPath,
		SHA256:        cfg.Update.SHA256,
		Size:          cfg.Update.Size,
		Notes:         cfg.Update.Notes,
	}
	if cfg.Update.Packages == nil {
		return device, fallback
	}
	if pkg, ok := cfg.Update.Packages[device]; ok {
		if pkg.LatestVersion == "" {
			pkg.LatestVersion = fallback.LatestVersion
		}
		if pkg.MinVersion == "" {
			pkg.MinVersion = fallback.MinVersion
		}
		if pkg.ReleaseURL == "" {
			pkg.ReleaseURL = fallback.ReleaseURL
		}
		if pkg.DownloadURL == "" {
			pkg.DownloadURL = fallback.DownloadURL
		}
		if pkg.AssetPath == "" {
			pkg.AssetPath = fallback.AssetPath
		}
		if pkg.SHA256 == "" {
			pkg.SHA256 = fallback.SHA256
		}
		if pkg.Size == 0 {
			pkg.Size = fallback.Size
		}
		if pkg.Notes == "" {
			pkg.Notes = fallback.Notes
		}
		return device, pkg
	}
	return device, fallback
}

func resolveUpdateDownloadURL(r *http.Request, pkg UpdatePackageConfig) string {
	if pkg.DownloadURL != "" {
		return pkg.DownloadURL
	}
	if pkg.AssetPath == "" {
		return ""
	}
	if strings.HasPrefix(pkg.AssetPath, "http://") || strings.HasPrefix(pkg.AssetPath, "https://") {
		return pkg.AssetPath
	}
	return fmt.Sprintf("%s://%s/api/update/download?asset=%s", requestScheme(r), r.Host, url.QueryEscape(pkg.AssetPath))
}

func requestScheme(r *http.Request) string {
	if proto := r.Header.Get("X-Forwarded-Proto"); proto != "" {
		return strings.Split(proto, ",")[0]
	}
	if r.TLS != nil {
		return "https"
	}
	return "http"
}

func resolveUpdateAssetPath(asset string) string {
	asset = filepath.Clean(strings.TrimPrefix(asset, "/"))
	if asset == "." || strings.HasPrefix(asset, "..") || filepath.IsAbs(asset) {
		return ""
	}
	return filepath.Join(cfg.DataDir, asset)
}

func proxiedGithubURL(rawURL string) string {
	proxy := strings.TrimRight(strings.TrimSpace(cfg.Update.GithubProxy), "/")
	if proxy == "" || strings.HasPrefix(rawURL, proxy+"/") {
		return rawURL
	}
	return proxy + "/" + strings.TrimPrefix(rawURL, "https://")
}

func githubAPIURL() string {
	if cfg.Update.GithubOwner == "" || cfg.Update.GithubRepo == "" {
		return ""
	}
	var raw string
	if cfg.Update.GithubTag != "" && cfg.Update.GithubTag != "latest" {
		raw = fmt.Sprintf("https://api.github.com/repos/%s/%s/releases/tags/%s", url.PathEscape(cfg.Update.GithubOwner), url.PathEscape(cfg.Update.GithubRepo), url.PathEscape(cfg.Update.GithubTag))
	} else {
		raw = fmt.Sprintf("https://api.github.com/repos/%s/%s/releases/latest", url.PathEscape(cfg.Update.GithubOwner), url.PathEscape(cfg.Update.GithubRepo))
	}
	return proxiedGithubURL(raw)
}

func githubRequestWithAccept(rawURL string, accept string) (*http.Response, error) {
	req, err := http.NewRequest("GET", proxiedGithubURL(rawURL), nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Accept", accept)
	req.Header.Set("User-Agent", "PulseBox-Updater")
	if cfg.Update.GithubToken != "" {
		req.Header.Set("Authorization", "Bearer "+cfg.Update.GithubToken)
	}
	client := &http.Client{Timeout: 10 * time.Minute}
	return client.Do(req)
}

func githubRequest(apiURL string) (*http.Response, error) {
	return githubRequestWithAccept(apiURL, "application/vnd.github+json")
}

type GithubRelease struct {
	TagName string `json:"tag_name"`
	Name    string `json:"name"`
	Body    string `json:"body"`
	Assets  []struct {
		Name string `json:"name"`
		URL  string `json:"url"`
		Size int64  `json:"size"`
	} `json:"assets"`
}

func fetchGithubRelease() (GithubRelease, error) {
	apiURL := githubAPIURL()
	if apiURL == "" {
		return GithubRelease{}, fmt.Errorf("github repo not configured")
	}
	log.Printf("[update] fetching release from: %s", apiURL)
	resp, err := githubRequest(apiURL)
	if err != nil {
		log.Printf("[update] release fetch failed: %v", err)
		return GithubRelease{}, err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		log.Printf("[update] release fetch bad status: %d", resp.StatusCode)
		return GithubRelease{}, fmt.Errorf("github release api status %d", resp.StatusCode)
	}
	var release GithubRelease
	if err := json.NewDecoder(io.LimitReader(resp.Body, 4<<20)).Decode(&release); err != nil {
		log.Printf("[update] release decode failed: %v", err)
		return GithubRelease{}, err
	}
	log.Printf("[update] release fetched: tag=%s name=%s assets=%d", release.TagName, release.Name, len(release.Assets))
	return release, nil
}

func releaseVersion(release GithubRelease) string {
	for _, value := range []string{release.TagName, release.Name} {
		value = strings.TrimSpace(strings.TrimPrefix(value, "v"))
		if value != "" {
			return value
		}
	}
	return ""
}

func releaseNotes(release GithubRelease) string {
	notes := strings.TrimSpace(release.Body)
	if notes != "" {
		return notes
	}
	return strings.TrimSpace(release.Name)
}

func enrichUpdatePackageFromGithub(pkg UpdatePackageConfig) UpdatePackageConfig {
	release, err := fetchGithubRelease()
	if err != nil {
		log.Printf("[update] fetch release notes failed: %v", err)
		return pkg
	}
	version := releaseVersion(release)
	notes := releaseNotes(release)
	log.Printf("[update] github release tag=%s name=%s assets=%d", release.TagName, release.Name, len(release.Assets))
	if pkg.LatestVersion == "" {
		pkg.LatestVersion = version
		log.Printf("[update] latest version from github: %s", version)
	}
	if pkg.Notes == "" {
		pkg.Notes = notes
	}
	for _, asset := range release.Assets {
		if pkg.AssetPath != "" && asset.Name == filepath.Base(pkg.AssetPath) && pkg.Size == 0 {
			pkg.Size = asset.Size
			break
		}
	}
	return pkg
}

func syncUpdateAssetFromRelease(device string, pkg UpdatePackageConfig, release GithubRelease) error {
	if pkg.AssetPath == "" {
		return fmt.Errorf("missing asset_path")
	}
	localPath := resolveUpdateAssetPath(pkg.AssetPath)
	if localPath == "" {
		return fmt.Errorf("invalid asset_path")
	}
	if _, err := os.Stat(localPath); err == nil {
		log.Printf("[update] asset already cached: device=%s path=%s", device, localPath)
		return nil
	}
	assetName := filepath.Base(pkg.AssetPath)
	assetURL := ""
	for _, asset := range release.Assets {
		if asset.Name == assetName {
			assetURL = asset.URL
			break
		}
	}
	if assetURL == "" {
		return fmt.Errorf("asset %s not found for %s", assetName, device)
	}
	log.Printf("[update] downloading asset: device=%s name=%s url=%s", device, assetName, assetURL)
	downloadResp, err := githubRequestWithAccept(assetURL, "application/octet-stream")
	if err != nil {
		return fmt.Errorf("request asset: %w", err)
	}
	defer downloadResp.Body.Close()
	if downloadResp.StatusCode < 200 || downloadResp.StatusCode >= 300 {
		return fmt.Errorf("github asset status %d", downloadResp.StatusCode)
	}
	dir := filepath.Dir(localPath)
	if err := os.MkdirAll(dir, 0755); err != nil {
		return fmt.Errorf("mkdir %s: %w", dir, err)
	}
	tmpPath := localPath + ".tmp"
	out, err := os.Create(tmpPath)
	if err != nil {
		return fmt.Errorf("create tmp: %w", err)
	}
	written, copyErr := io.Copy(out, downloadResp.Body)
	closeErr := out.Close()
	if copyErr != nil {
		os.Remove(tmpPath)
		return fmt.Errorf("download copy failed after %d bytes: %w", written, copyErr)
	}
	if closeErr != nil {
		os.Remove(tmpPath)
		return fmt.Errorf("close tmp: %w", closeErr)
	}
	if written == 0 {
		os.Remove(tmpPath)
		return fmt.Errorf("download returned 0 bytes")
	}
	if err := os.Rename(tmpPath, localPath); err != nil {
		os.Remove(tmpPath)
		return fmt.Errorf("rename %s -> %s: %w", tmpPath, localPath, err)
	}
	log.Printf("[update] asset cached: device=%s path=%s size=%d", device, localPath, written)
	return nil
}

func syncUpdateAsset(device string, pkg UpdatePackageConfig) error {
	release, err := fetchGithubRelease()
	if err != nil {
		return err
	}
	return syncUpdateAssetFromRelease(device, pkg, release)
}

func syncAllUpdateAssets() {
	if !cfg.Update.SyncAll || cfg.Update.Packages == nil {
		log.Printf("[update] startup sync skipped: sync_all=%v packages=%v", cfg.Update.SyncAll, cfg.Update.Packages != nil)
		return
	}
	log.Printf("[update] startup sync: fetching latest release from github...")
	release, err := fetchGithubRelease()
	if err != nil {
		log.Printf("[update] startup sync failed: %v", err)
		return
	}
	version := releaseVersion(release)
	log.Printf("[update] startup sync: latest version=%s tag=%s assets=%d", version, release.TagName, len(release.Assets))
	succeeded := 0
	failed := 0
	for device, pkg := range cfg.Update.Packages {
		if err := syncUpdateAssetFromRelease(device, pkg, release); err != nil {
			log.Printf("[update] sync asset failed device=%s asset=%s: %v", device, pkg.AssetPath, err)
			failed++
		} else {
			succeeded++
		}
	}
	log.Printf("[update] startup sync complete: version=%s succeeded=%d failed=%d total=%d", version, succeeded, failed, len(cfg.Update.Packages))
}

func resolveDeviceID(db *DB, rawID string) string {
	if rawID == "" {
		return ""
	}
	id := strings.TrimSpace(strings.ToUpper(rawID))
	if len(id) >= 6 && len(id) <= 7 && shortIDRe.MatchString(id) {
		return db.ResolveShortID(id)
	}
	trimmed := strings.TrimSpace(rawID)
	if len(trimmed) >= 8 && hexRe.MatchString(trimmed) {
		return trimmed
	}
	return ""
}

func randomHex(n int) string {
	b := make([]byte, n)
	rand.Read(b)
	return hex.EncodeToString(b)
}

func randomCode(digits int) string {
	b := make([]byte, digits)
	rand.Read(b)
	code := ""
	for _, v := range b {
		code += fmt.Sprintf("%d", v%10)
	}
	return code
}

func formatKey(raw string) string {
	var p []string
	for i := 0; i < len(raw); i += 4 {
		e := i + 4
		if e > len(raw) {
			e = len(raw)
		}
		p = append(p, raw[i:e])
	}
	return strings.Join(p, "-")
}

func getLicenseStatus(lic *LicenseRecord) string {
	if lic == nil {
		return "expired"
	}
	now := time.Now().UnixMilli()
	if lic.ExpiresAt == -1 || lic.ExpiresAt > now {
		return "active"
	}
	if lic.ExpiresAt+int64(cfg.GracePeriodHrs)*3600*1000 > now {
		return "grace"
	}
	return "expired"
}

func planInfo(plan string) (string, int, int, int, string) {
	switch plan {
	case "test":
		return "测试 0.1元", 1, 0, 0, "0.10"
	case "week":
		return "周卡 7天", 7, 2, 3, "2.00"
	case "month":
		return "月卡 30天", 30, 8, 3, "8.00"
	case "year":
		return "年卡 365天", 365, 30, 3, "30.00"
	case "perm":
		return "永久", -1, 50, 3, "50.00"
	default:
		return "月卡 30天", 30, 8, 3, "8.00"
	}
}

func buildPaymentParams(params map[string]string) string {
	keys := make([]string, 0, len(params))
	for k, v := range params {
		if v == "" || k == "sign" || k == "sign_type" {
			continue
		}
		keys = append(keys, k)
	}
	sort.Strings(keys)
	parts := make([]string, 0, len(keys))
	for _, k := range keys {
		parts = append(parts, k+"="+params[k])
	}
	return strings.Join(parts, "&")
}

func signPaymentParams(params map[string]string) string {
	sum := md5.Sum([]byte(buildPaymentParams(params) + cfg.Payment.Key))
	return hex.EncodeToString(sum[:])
}

func verifyPaymentParams(params map[string]string) bool {
	sign := strings.ToLower(params["sign"])
	if sign == "" || cfg.Payment.Key == "" {
		return false
	}
	return signPaymentParams(params) == sign
}

func formValuesToMap(v url.Values) map[string]string {
	m := map[string]string{}
	for k, values := range v {
		if len(values) > 0 {
			m[k] = values[0]
		}
	}
	return m
}

func clientIP(r *http.Request) string {
	for _, header := range []string{"CF-Connecting-IP", "X-Real-IP", "X-Forwarded-For"} {
		value := strings.TrimSpace(r.Header.Get(header))
		if value == "" {
			continue
		}
		if comma := strings.Index(value, ","); comma >= 0 {
			value = strings.TrimSpace(value[:comma])
		}
		if value != "" {
			return value
		}
	}
	host := r.RemoteAddr
	if idx := strings.LastIndex(host, ":"); idx > 0 {
		host = host[:idx]
	}
	host = strings.Trim(host, "[]")
	if host == "" || host == "::1" {
		return "127.0.0.1"
	}
	return host
}

func paymentGatewayURL(path string) string {
	base := strings.TrimRight(cfg.Payment.Gateway, "/")
	if base == "" {
		base = "https://example.com"
	}
	return base + path
}

func startPaymentCleanup(db *DB) {
	removed := db.CleanupPendingPayments(24 * time.Hour)
	if removed > 0 {
		log.Printf("[payment] cleaned %d stale pending orders on startup", removed)
	}
	go func() {
		for range time.Tick(1 * time.Hour) {
			removed := db.CleanupPendingPayments(24 * time.Hour)
			if removed > 0 {
				log.Printf("[payment] cleaned %d stale pending orders", removed)
			}
		}
	}()
}

// --- Email ---

func sendVerifyEmail(qq, code string) error {
	if cfg.SMTP.User == "" || cfg.SMTP.Password == "" {
		return fmt.Errorf("SMTP not configured")
	}
	to := qq + "@qq.com"
	subject := "PulseBox 验证码"

	tmplData, err := os.ReadFile("email.html")
	if err != nil {
		return fmt.Errorf("load email.html: %w", err)
	}
	htmlBody := strings.ReplaceAll(string(tmplData), "{{CODE}}", code)

	boundary := "pulsebox_boundary_" + randomHex(8)
	plainBody := fmt.Sprintf("您的验证码是: %s\n10分钟内有效。", code)
	msg := fmt.Sprintf("From: %s <%s>\r\nTo: %s\r\nSubject: %s\r\nMIME-Version: 1.0\r\nContent-Type: multipart/alternative; boundary=%s\r\n\r\n--%s\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n%s\r\n--%s\r\nContent-Type: text/html; charset=UTF-8\r\n\r\n%s\r\n--%s--\r\n",
		cfg.SMTP.FromName, cfg.SMTP.User, to, subject, boundary, boundary, plainBody, boundary, htmlBody, boundary)

	addr := fmt.Sprintf("%s:%d", cfg.SMTP.Host, cfg.SMTP.Port)
	auth := smtp.PlainAuth("", cfg.SMTP.User, cfg.SMTP.Password, cfg.SMTP.Host)

	// QQ SMTP uses implicit TLS on port 465
	conn, err := tls.Dial("tcp", addr, &tls.Config{ServerName: cfg.SMTP.Host})
	if err != nil {
		return err
	}
	defer conn.Close()

	client, err := smtp.NewClient(conn, cfg.SMTP.Host)
	if err != nil {
		return err
	}
	defer client.Close()

	if err = client.Auth(auth); err != nil {
		return err
	}
	if err = client.Mail(cfg.SMTP.User); err != nil {
		return err
	}
	if err = client.Rcpt(to); err != nil {
		return err
	}

	w, err := client.Data()
	if err != nil {
		return err
	}
	_, err = w.Write([]byte(msg))
	if err != nil {
		return err
	}
	w.Close()
	client.Quit()
	return nil
}

// --- JSON response ---

func jsonResp(w http.ResponseWriter, data interface{}, status int, origin string) {
	w.Header().Set("Content-Type", "application/json")
	if origin != "" {
		w.Header().Set("Access-Control-Allow-Origin", origin)
	}
	w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
	w.Header().Set("Access-Control-Allow-Headers", "Content-Type, X-Admin-Token, X-Session-Token, X-PB-Key")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(data)
}

func readBody(r *http.Request) map[string]interface{} {
	var body map[string]interface{}
	json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&body)
	if body == nil {
		body = map[string]interface{}{}
	}
	return body
}

func getStr(m map[string]interface{}, key string) string {
	if v, ok := m[key]; ok {
		if s, ok := v.(string); ok {
			return s
		}
	}
	return ""
}

func getFloat(m map[string]interface{}, key string) float64 {
	if v, ok := m[key]; ok {
		if f, ok := v.(float64); ok {
			return f
		}
	}
	return 0
}

// --- Main ---

func main() {
	configPath := "config.json"
	if v := os.Getenv("CONFIG"); v != "" {
		configPath = v
	}
	cfg = loadConfig(configPath)

	// Env overrides
	if v := os.Getenv("ADMIN_TOKEN"); v != "" {
		cfg.AdminToken = v
	}
	if v := os.Getenv("HMAC_SECRET"); v != "" {
		cfg.HMACSecret = v
	}
	if v := os.Getenv("LISTEN"); v != "" {
		cfg.Listen = v
	}
	if v := os.Getenv("DATA_DIR"); v != "" {
		cfg.DataDir = v
	}

	db, err := NewDB(cfg.DataDir)
	if err != nil {
		log.Fatalf("DB init failed: %v", err)
	}
	log.Printf("[server] config origin=%s data=%s payment_enabled=%v require_qq=%v", cfg.AllowedOrigin, cfg.DataDir, cfg.Payment.Enabled, cfg.RequireQQBinding)
	startPaymentCleanup(db)
	go syncAllUpdateAssets()
	nonces := NewNonceStore()
	rateLimiter := NewRateLimiter()

	mux := http.NewServeMux()

	// Portal
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/favicon.png" || r.URL.Path == "/favicon.ico" {
			data, _ := portalHTML.ReadFile("favicon.png")
			w.Header().Set("Content-Type", "image/png")
			w.Write(data)
			return
		}
		if r.URL.Path != "/" && r.URL.Path != "/index.html" && r.URL.Path != "/admin" {
			jsonResp(w, map[string]string{"error": "Not Found"}, 404, "")
			return
		}
		data, _ := portalHTML.ReadFile("portal.html")
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Write(data)
	})

	// API
	mux.HandleFunc("/api/pay/notify", func(w http.ResponseWriter, r *http.Request) { handlePayNotify(db, w, r) })
	mux.HandleFunc("/api/pay/return", func(w http.ResponseWriter, r *http.Request) { handlePayReturn(db, w, r) })

	mux.HandleFunc("/api/", func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		if r.Method == "OPTIONS" {
			o := origin
			if o == "" {
				o = "*"
			}
			w.Header().Set("Access-Control-Allow-Origin", o)
			w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
			w.Header().Set("Access-Control-Allow-Headers", "Content-Type, X-Admin-Token, X-Session-Token, X-PB-Key, X-Bili-Cookie")
			w.WriteHeader(204)
			return
		}
		path := strings.TrimPrefix(r.URL.Path, "/api")

		// Admin
		if strings.HasPrefix(path, "/admin/") {
			at := r.Header.Get("X-Admin-Token")
			if at != cfg.AdminToken {
				rateLimiter.Record("admin_fail:" + clientIP(r))
				if _, ra := rateLimiter.Check("admin_fail:"+clientIP(r), 15*time.Minute, 5); ra > 0 {
					jsonResp(w, map[string]interface{}{"error": fmt.Sprintf("登录尝试过多，请 %d 秒后重试", int(ra.Seconds()))}, 429, origin)
				} else {
					jsonResp(w, map[string]string{"error": "Unauthorized"}, 401, origin)
				}
				return
			}
			rateLimiter.Check("admin_fail:"+clientIP(r), 15*time.Minute, 5)
			handleAdmin(db, w, r, path, origin)
			return
		}

		// CORS
		if origin != "" && origin != cfg.AllowedOrigin {
			ref := r.Header.Get("Referer")
			refOrig := ""
			if idx := strings.Index(ref, "://"); idx > 0 {
				after := ref[idx+3:]
				if si := strings.Index(after, "/"); si > 0 {
					refOrig = ref[:idx+3] + after[:si]
				}
			}
			if refOrig != origin {
				jsonResp(w, map[string]string{"error": "Forbidden"}, 403, origin)
				return
			}
		}
		if origin == "" {
			origin = "*"
		}

		if requiresPBKey(path) && !verifyPBKey(r.Header.Get("X-PB-Key")) {
			jsonResp(w, map[string]string{"error": "Invalid client key"}, 401, origin)
			return
		}

		handleAPI(db, nonces, rateLimiter, w, r, path, origin)
	})

	log.Printf("PulseBox server on %s (data: %s)", cfg.Listen, cfg.DataDir)
	if err := http.ListenAndServe(cfg.Listen, mux); err != nil {
		log.Fatalf("Server error: %v", err)
	}
}

// --- API Router ---

func handleAPI(db *DB, nonces *NonceStore, rl *RateLimiter, w http.ResponseWriter, r *http.Request, path, origin string) {
	if r.Method == "GET" && path == "/health" {
		jsonResp(w, map[string]interface{}{"status": "ok", "ts": time.Now().UnixMilli()}, 200, origin)
		return
	}
	if r.Method == "GET" && path == "/update/check" {
		handleUpdateCheck(w, r, origin)
		return
	}
	if r.Method == "GET" && path == "/update/download" {
		handleUpdateDownload(w, r)
		return
	}
	if r.Method == "GET" && path == "/bilibili/stream" {
		handleBilibiliStream(w, r)
		return
	}
	if r.Method != "POST" {
		jsonResp(w, map[string]string{"error": "Use POST"}, 405, origin)
		return
	}

	body := readBody(r)

	switch path {
	case "/challenge":
		handleChallenge(nonces, w, origin)
	case "/status":
		ip := clientIP(r)
		if _, ra := rl.Check("status:"+ip, 60*time.Second, 30); ra > 0 {
			jsonResp(w, map[string]interface{}{"error": "查询过于频繁，请稍后重试", "retry_after": int(ra.Seconds())}, 429, origin)
			return
		}
		rl.Record("status:" + ip)
		handleStatus(db, w, getStr(body, "device_id"), origin)
	case "/redeem":
		ip := clientIP(r)
		if _, ra := rl.Check("redeem:"+ip, 10*time.Minute, 10); ra > 0 {
			jsonResp(w, map[string]interface{}{"error": fmt.Sprintf("尝试过于频繁，请 %d 秒后重试", int(ra.Seconds()))}, 429, origin)
			return
		}
		rl.Record("redeem:" + ip)
		handleRedeem(db, nonces, w, body, origin)
	case "/bind-qq":
		ip := clientIP(r)
		if _, ra := rl.Check("bindqq:"+ip, 10*time.Minute, 10); ra > 0 {
			jsonResp(w, map[string]interface{}{"error": fmt.Sprintf("操作过于频繁，请 %d 秒后重试", int(ra.Seconds()))}, 429, origin)
			return
		}
		rl.Record("bindqq:" + ip)
		handleBindQQ(db, nonces, w, body, origin)
	case "/unbind":
		handleUnbind(db, w, body, origin)
	case "/unbind-with-qq":
		ip := clientIP(r)
		if _, ra := rl.Check("unbind:"+ip, 10*time.Minute, 5); ra > 0 {
			jsonResp(w, map[string]interface{}{"error": fmt.Sprintf("操作过于频繁，请 %d 秒后重试", int(ra.Seconds()))}, 429, origin)
			return
		}
		rl.Record("unbind:" + ip)
		handleUnbindWithQQ(db, w, body, origin)
	case "/register":
		handleRegister(db, nonces, w, body, origin)
	case "/verify":
		handleVerify(db, nonces, w, body, origin)
	case "/send-code":
		ip := clientIP(r)
		if _, ra := rl.Check("sendcode:"+ip, 10*time.Minute, 3); ra > 0 {
			jsonResp(w, map[string]interface{}{"error": fmt.Sprintf("发送过于频繁，请 %d 秒后重试", int(ra.Seconds()))}, 429, origin)
			return
		}
		rl.Record("sendcode:" + ip)
		handleSendCode(db, w, body, origin)
	case "/login":
		handleLogin(db, w, body, origin)
	case "/my-devices":
		handleMyDevices(db, w, r, origin)
	case "/unbind-device":
		handleUnbindDevice(db, w, r, body, origin)
	case "/swap-device":
		handleSwapDevice(db, w, r, body, origin)
	case "/device-info":
		handleDeviceInfo(db, w, getStr(body, "device_id"), origin)
	case "/lookup-device":
		handleLookupDevice(db, w, body, origin)
	case "/pay/plans":
		handlePayPlans(w, origin)
	case "/pay/create":
		handlePayCreate(db, w, r, body, origin)
	case "/pay/query":
		handlePayQuery(db, w, body, origin)
	default:
		jsonResp(w, map[string]string{"error": "Not Found"}, 404, origin)
	}
}

func handleChallenge(nonces *NonceStore, w http.ResponseWriter, origin string) {
	nonce := randomHex(16)
	ts := time.Now().UnixMilli()
	sig := signData(fmt.Sprintf("%s:%d", nonce, ts))
	nonces.Add(nonce)
	jsonResp(w, map[string]interface{}{"nonce": nonce, "ts": ts, "signature": sig}, 200, origin)
}

func handleUpdateCheck(w http.ResponseWriter, r *http.Request, origin string) {
	currentVersion := r.URL.Query().Get("version")
	device, pkg := resolveUpdatePackage(r.URL.Query().Get("device"))
	log.Printf("[update] check request: device=%s version=%s", device, currentVersion)
	pkg = enrichUpdatePackageFromGithub(pkg)
	latestVersion := pkg.LatestVersion
	if latestVersion == "" {
		latestVersion = currentVersion
	}
	downloadURL := resolveUpdateDownloadURL(r, pkg)
	available := cfg.Update.Enabled && currentVersion != "" && compareVersion(currentVersion, latestVersion) < 0 && downloadURL != ""
	log.Printf("[update] check result: device=%s current=%s latest=%s available=%v url=%s", device, currentVersion, latestVersion, available, downloadURL)
	if available && pkg.DownloadURL == "" && pkg.AssetPath != "" {
		if cfg.Update.SyncAll {
			go syncAllUpdateAssets()
		} else if err := syncUpdateAsset(device, pkg); err != nil {
			log.Printf("[update] sync asset failed device=%s asset=%s: %v", device, pkg.AssetPath, err)
		}
	}
	force := false
	if pkg.MinVersion != "" && currentVersion != "" {
		force = compareVersion(currentVersion, pkg.MinVersion) < 0
	}
	jsonResp(w, map[string]interface{}{
		"enabled":        cfg.Update.Enabled,
		"available":      available,
		"force":          force,
		"device":         device,
		"version":        latestVersion,
		"current_version": currentVersion,
		"min_version":    pkg.MinVersion,
		"release_url":    pkg.ReleaseURL,
		"download_url":   downloadURL,
		"sha256":         pkg.SHA256,
		"size":           pkg.Size,
		"notes":          pkg.Notes,
	}, 200, origin)
}

func handleUpdateDownload(w http.ResponseWriter, r *http.Request) {
	asset := r.URL.Query().Get("asset")
	log.Printf("[update] download request: asset=%s remote=%s", asset, r.RemoteAddr)
	assetPath := resolveUpdateAssetPath(asset)
	if assetPath == "" {
		jsonResp(w, map[string]string{"error": "Invalid asset"}, 400, "*")
		return
	}
	if _, err := os.Stat(assetPath); err != nil {
		log.Printf("[update] asset not cached, attempting sync: asset=%s", asset)
		for device, pkg := range cfg.Update.Packages {
			if pkg.AssetPath == asset {
				if syncErr := syncUpdateAsset(device, pkg); syncErr != nil {
					log.Printf("[update] lazy sync failed device=%s asset=%s: %v", device, asset, syncErr)
				}
				break
			}
		}
	}
	file, err := os.Open(assetPath)
	if err != nil {
		jsonResp(w, map[string]string{"error": "Asset not found"}, 404, "*")
		return
	}
	defer file.Close()
	stat, err := file.Stat()
	if err != nil || stat.IsDir() {
		jsonResp(w, map[string]string{"error": "Asset not found"}, 404, "*")
		return
	}
	w.Header().Set("Content-Type", "application/octet-stream")
	w.Header().Set("Content-Disposition", "attachment; filename=\""+filepath.Base(assetPath)+"\"")
	log.Printf("[update] serving asset: asset=%s path=%s size=%d", asset, assetPath, stat.Size())
	http.ServeContent(w, r, filepath.Base(assetPath), stat.ModTime(), file)
}

func handlePayPlans(w http.ResponseWriter, origin string) {
	plans := []map[string]interface{}{}
	for _, name := range []string{"week", "month", "year", "perm"} {
		label, days, price, swaps, money := planInfo(name)
		plans = append(plans, map[string]interface{}{"name": name, "label": label, "days": days, "price": price, "money": money, "max_swaps": swaps})
	}
	jsonResp(w, map[string]interface{}{"enabled": cfg.Payment.Enabled, "require_qq_binding": cfg.RequireQQBinding, "plans": plans, "pay_types": []string{"alipay", "wxpay", "qqpay"}}, 200, origin)
}

func handlePayCreate(db *DB, w http.ResponseWriter, r *http.Request, body map[string]interface{}, origin string) {
	if !cfg.Payment.Enabled || cfg.Payment.PID == "" || cfg.Payment.Key == "" {
		jsonResp(w, map[string]string{"error": "支付未配置"}, 503, origin)
		return
	}
	deviceID := getStr(body, "device_id")
	planName := getStr(body, "plan")
	if planName == "test" {
		at := r.Header.Get("X-Admin-Token")
		if at != cfg.AdminToken {
			jsonResp(w, map[string]string{"error": "Unauthorized"}, 401, origin)
			return
		}
	}
	payType := getStr(body, "pay_type")
	if payType == "" {
		payType = "alipay"
	}
	if payType != "alipay" && payType != "wxpay" && payType != "qqpay" && payType != "bank" {
		jsonResp(w, map[string]string{"error": "不支持的支付方式"}, 400, origin)
		return
	}
	fullID := resolveDeviceID(db, deviceID)
	if fullID == "" {
		jsonResp(w, map[string]string{"error": "Invalid device_id"}, 400, origin)
		return
	}
	if db.IsBanned(fullID) {
		jsonResp(w, map[string]string{"error": "设备已被封禁"}, 403, origin)
		return
	}
	dev := db.GetDevice(fullID)
	if dev == nil {
		jsonResp(w, map[string]string{"error": "Device not registered"}, 400, origin)
		return
	}
	if lic := currentDeviceLicense(db, dev); lic != nil && lic.ExpiresAt == -1 {
		jsonResp(w, map[string]string{"error": "该设备已是永久套餐，无需继续购买"}, 400, origin)
		return
	}
	if cfg.RequireQQBinding && dev.BoundQQ == "" {
		jsonResp(w, map[string]string{"error": "请先绑定 QQ"}, 400, origin)
		return
	}

	label, _, _, _, money := planInfo(planName)
	now := time.Now().UnixMilli()
	outTradeNo := fmt.Sprintf("PB%d%s", now, strings.ToUpper(randomHex(3)))
	defaultNotify := cfg.AllowedOrigin + "/api/pay/notify"
	defaultReturn := cfg.AllowedOrigin + "/api/pay/return"
	params := map[string]string{
		"pid": cfg.Payment.PID, "type": payType, "out_trade_no": outTradeNo,
		"notify_url": cfg.Payment.NotifyURL, "return_url": cfg.Payment.ReturnURL,
		"name": "PulseBox " + label, "money": money, "clientip": clientIP(r),
		"param": fullID + "|" + planName, "sign_type": "MD5",
	}
	if params["notify_url"] == "" {
		params["notify_url"] = defaultNotify
	}
	if params["return_url"] == "" {
		params["return_url"] = defaultReturn
	}
	params["sign"] = signPaymentParams(params)
	log.Printf("[payment] create order=%s device=%s plan=%s amount=%s type=%s ip=%s", outTradeNo, hexToShortID(fullID), planName, money, payType, params["clientip"])
	resp, err := http.PostForm(paymentGatewayURL("/mapi.php"), url.Values{
		"pid": {params["pid"]}, "type": {params["type"]}, "out_trade_no": {params["out_trade_no"]},
		"notify_url": {params["notify_url"]}, "return_url": {params["return_url"]}, "name": {params["name"]}, "money": {params["money"]},
		"clientip": {params["clientip"]}, "param": {params["param"]}, "sign_type": {params["sign_type"]}, "sign": {params["sign"]},
	})
	if err != nil {
		jsonResp(w, map[string]string{"error": "支付平台请求失败"}, 502, origin)
		return
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	var data map[string]interface{}
	if err := json.Unmarshal(raw, &data); err != nil {
		jsonResp(w, map[string]string{"error": "支付平台返回异常"}, 502, origin)
		return
	}
	if fmt.Sprint(data["code"]) != "1" {
		log.Printf("[payment] create failed order=%s msg=%v raw=%s", outTradeNo, data["msg"], string(raw))
		jsonResp(w, map[string]interface{}{"error": data["msg"], "raw": data}, 400, origin)
		return
	}
	payInfo := fmt.Sprint(data["payurl"])
	payTypeResult := "jump"
	if payInfo == "" || payInfo == "<nil>" {
		payInfo = fmt.Sprint(data["urlscheme"])
		payTypeResult = "urlscheme"
	}
	if payInfo == "" || payInfo == "<nil>" {
		payInfo = fmt.Sprint(data["qrcode"])
		payTypeResult = "qrcode"
	}
	db.PutPayment(&PaymentOrder{OutTradeNo: outTradeNo, TradeNo: fmt.Sprint(data["trade_no"]), DeviceID: fullID, ShortID: hexToShortID(fullID), PlanName: planName, PayType: payType, Money: money, Status: "pending", CreatedAt: now})
	log.Printf("[payment] create success order=%s trade=%v pay_type=%s", outTradeNo, data["trade_no"], payTypeResult)
	jsonResp(w, map[string]interface{}{"success": true, "order": db.GetPayment(outTradeNo), "pay_type": payTypeResult, "pay_info": payInfo, "raw": data}, 200, origin)
}

func handlePayQuery(db *DB, w http.ResponseWriter, body map[string]interface{}, origin string) {
	outTradeNo := getStr(body, "out_trade_no")
	if outTradeNo == "" {
		jsonResp(w, map[string]string{"error": "Missing out_trade_no"}, 400, origin)
		return
	}
	order := db.GetPayment(outTradeNo)
	if order == nil {
		jsonResp(w, map[string]string{"error": "Order not found"}, 404, origin)
		return
	}
	jsonResp(w, map[string]interface{}{"success": true, "order": order}, 200, origin)
}

func handlePayNotify(db *DB, w http.ResponseWriter, r *http.Request) {
	if err := r.ParseForm(); err != nil {
		w.WriteHeader(400)
		w.Write([]byte("fail"))
		return
	}
	params := formValuesToMap(r.Form)
	if !verifyPaymentParams(params) || params["trade_status"] != "TRADE_SUCCESS" {
		log.Printf("[payment] notify rejected order=%s status=%s", params["out_trade_no"], params["trade_status"])
		w.WriteHeader(400)
		w.Write([]byte("fail"))
		return
	}
	if activatePaidOrder(db, params["out_trade_no"], params["trade_no"]) {
		w.Write([]byte("success"))
		return
	}
	w.WriteHeader(404)
	w.Write([]byte("fail"))
}

func handlePayReturn(db *DB, w http.ResponseWriter, r *http.Request) {
	if err := r.ParseForm(); err != nil {
		http.Redirect(w, r, "/?pay=failed", http.StatusFound)
		return
	}
	params := formValuesToMap(r.Form)
	ok := verifyPaymentParams(params) && params["trade_status"] == "TRADE_SUCCESS"
	if ok {
		activatePaidOrder(db, params["out_trade_no"], params["trade_no"])
		http.Redirect(w, r, "/?pay=success&out_trade_no="+url.QueryEscape(params["out_trade_no"]), http.StatusFound)
		return
	}
	http.Redirect(w, r, "/?pay=failed", http.StatusFound)
}

func activatePaidOrder(db *DB, outTradeNo, tradeNo string) bool {
	order := db.GetPayment(outTradeNo)
	if order == nil {
		return false
	}
	if order.Status == "paid" {
		return true
	}
	_, days, _, swaps, _ := planInfo(order.PlanName)
	now := time.Now().UnixMilli()
	dev := db.GetDevice(order.DeviceID)
	if dev == nil {
		dev = &DeviceRecord{DeviceID: order.DeviceID, RegisteredAt: now}
	}
	lic := currentDeviceLicense(db, dev)
	if lic != nil && lic.ExpiresAt == -1 {
		log.Printf("[payment] skip activation order=%s device=%s reason=permanent", outTradeNo, order.ShortID)
		order.Status = "paid"
		order.TradeNo = tradeNo
		order.LicenseKey = lic.Key
		order.PaidAt = now
		db.PutPayment(order)
		return true
	}
	base := now
	if lic != nil && lic.ExpiresAt > now {
		base = lic.ExpiresAt
	}
	expires := int64(-1)
	if days > 0 {
		expires = base + int64(days)*86400000
	}
	key := ""
	if lic != nil {
		key = lic.Key
	}
	if lic == nil || key == "" {
		key = formatKey(randomHex(16))
		lic = &LicenseRecord{Key: key, MaxDevices: 1, Devices: []string{order.DeviceID}, CreatedAt: now}
	}
	lic.PlanName = order.PlanName
	lic.DurationDays = days
	lic.MaxSwaps = swaps
	lic.ExpiresAt = expires
	hasDevice := false
	for _, id := range lic.Devices {
		if id == order.DeviceID {
			hasDevice = true
			break
		}
	}
	if !hasDevice {
		lic.Devices = append(lic.Devices, order.DeviceID)
	}
	db.PutLicense(lic)
	dev.LicenseKey = key
	dev.LastLicenseKey = key
	dev.ActivatedAt = now
	db.PutDevice(dev)
	order.Status = "paid"
	order.TradeNo = tradeNo
	order.LicenseKey = key
	order.PaidAt = now
	db.PutPayment(order)
	log.Printf("[payment] activated order=%s device=%s plan=%s license=%s expires=%d", outTradeNo, order.ShortID, order.PlanName, key, expires)
	return true
}

func currentDeviceLicense(db *DB, dev *DeviceRecord) *LicenseRecord {
	if dev == nil {
		return nil
	}
	if dev.LicenseKey != "" {
		if lic := db.GetLicense(dev.LicenseKey); lic != nil {
			return lic
		}
	}
	for _, lic := range db.ListLicenses() {
		for _, id := range lic.Devices {
			if id == dev.DeviceID {
				return lic
			}
		}
	}
	return nil
}

func stackLicenseOntoDevice(db *DB, dev *DeviceRecord, lic *LicenseRecord, now int64) *LicenseRecord {
	current := currentDeviceLicense(db, dev)
	if current == nil || current.Key == lic.Key || lic.ExpiresAt == -1 {
		return lic
	}
	if current.ExpiresAt == -1 {
		return current
	}
	base := now
	if current.ExpiresAt > now {
		base = current.ExpiresAt
	}
	if lic.DurationDays > 0 {
		current.ExpiresAt = base + int64(lic.DurationDays)*86400000
		current.DurationDays += lic.DurationDays
	}
	current.PlanName = lic.PlanName
	if lic.MaxSwaps > current.MaxSwaps {
		current.MaxSwaps = lic.MaxSwaps
	}
	hasDevice := false
	for _, id := range current.Devices {
		if id == dev.DeviceID {
			hasDevice = true
			break
		}
	}
	if !hasDevice {
		current.Devices = append(current.Devices, dev.DeviceID)
	}
	lic.Revoked = true
	lic.Devices = []string{}
	db.PutLicense(lic)
	return current
}

func handleStatus(db *DB, w http.ResponseWriter, deviceID, origin string) {
	if deviceID == "" {
		jsonResp(w, map[string]string{"error": "Missing device_id"}, 400, origin)
		return
	}

	fullID := resolveDeviceID(db, deviceID)
	if fullID == "" {
		jsonResp(w, map[string]interface{}{"status": "new", "message": "Invalid device ID"}, 200, origin)
		return
	}

	// Ban check
	if db.IsBanned(fullID) {
		jsonResp(w, map[string]interface{}{"status": "banned", "device_id": fullID, "short_id": hexToShortID(fullID), "message": "设备已被封禁"}, 200, origin)
		return
	}

	dev := db.GetDevice(fullID)
	if dev == nil {
		jsonResp(w, map[string]interface{}{"status": "new", "message": "Device not registered"}, 200, origin)
		return
	}

	lic := currentDeviceLicense(db, dev)
	status := getLicenseStatus(lic)

	// Server-side trial
	trialStart := db.GetTrialStart(fullID)
	trialDuration := int64(cfg.TrialDurationHrs) * 3600 * 1000
	trialEnd := int64(0)
	inTrial := false
	if trialStart > 0 {
		trialEnd = trialStart + trialDuration
		inTrial = time.Now().UnixMilli() < trialEnd
	}

	if status == "expired" && inTrial {
		status = "trial"
	}
	if status == "expired" && trialStart == 0 {
		// First time: start trial on server
		db.SetTrialStart(fullID, time.Now().UnixMilli())
		trialStart = db.GetTrialStart(fullID)
		trialEnd = trialStart + trialDuration
		status = "trial"
		inTrial = true
	}

	resp := map[string]interface{}{
		"status":             status,
		"device_id":          fullID,
		"short_id":           hexToShortID(fullID),
		"license_key":        dev.LicenseKey,
		"last_license_key":   dev.LastLicenseKey,
		"activated_at":       dev.ActivatedAt,
		"bound_qq":           dev.BoundQQ,
		"require_qq_binding": cfg.RequireQQBinding,
	}
	if lic != nil {
		resp["expires_at"] = lic.ExpiresAt
		resp["plan_name"] = lic.PlanName
		resp["max_swaps"] = lic.MaxSwaps
		resp["swap_count"] = lic.SwapCount
		resp["swaps_remaining"] = lic.MaxSwaps - lic.SwapCount
	}
	if inTrial {
		resp["trial_end"] = trialEnd
	}
	jsonResp(w, resp, 200, origin)
}

func handleRedeem(db *DB, nonces *NonceStore, w http.ResponseWriter, body map[string]interface{}, origin string) {
	deviceID := getStr(body, "device_id")
	licenseKey := getStr(body, "license_key")
	nonce := getStr(body, "nonce")
	if deviceID == "" || licenseKey == "" || nonce == "" {
		jsonResp(w, map[string]string{"error": "Missing fields"}, 400, origin)
		return
	}

	fullID := resolveDeviceID(db, deviceID)
	if fullID == "" {
		jsonResp(w, map[string]string{"error": "Invalid device_id"}, 400, origin)
		return
	}

	if db.IsBanned(fullID) {
		jsonResp(w, map[string]string{"error": "设备已被封禁"}, 403, origin)
		return
	}

	if !nonces.Validate(nonce) {
		jsonResp(w, map[string]string{"error": "Invalid nonce"}, 400, origin)
		return
	}
	tsInt := int64(getFloat(body, "ts"))
	if signData(fmt.Sprintf("%s:%d", nonce, tsInt)) != getStr(body, "signature") {
		jsonResp(w, map[string]string{"error": "Bad signature"}, 400, origin)
		return
	}
	if time.Now().UnixMilli()-tsInt > 5*60*1000 {
		jsonResp(w, map[string]string{"error": "Expired"}, 400, origin)
		return
	}

	dev := db.GetDevice(fullID)
	if dev == nil {
		dev = &DeviceRecord{DeviceID: fullID, RegisteredAt: time.Now().UnixMilli()}
		db.PutDevice(dev)
		db.SetShortIDMapping(hexToShortID(fullID), fullID)
	}

	if cfg.RequireQQBinding && dev.BoundQQ == "" {
		jsonResp(w, map[string]string{"error": "请先绑定QQ再激活设备"}, 400, origin)
		return
	}

	lic := db.GetLicense(licenseKey)
	if lic == nil {
		jsonResp(w, map[string]string{"error": "Invalid license key"}, 400, origin)
		return
	}
	if lic.Revoked {
		jsonResp(w, map[string]string{"error": "License revoked"}, 400, origin)
		return
	}

	hasDev := false
	for _, d := range lic.Devices {
		if d == fullID {
			hasDev = true
			break
		}
	}
	if len(lic.Devices) >= lic.MaxDevices && !hasDev {
		jsonResp(w, map[string]string{"error": "Max devices reached"}, 400, origin)
		return
	}
	now := time.Now().UnixMilli()
	if !hasDev {
		lic.Devices = append(lic.Devices, fullID)
		db.PutLicense(lic)
	}

	finalLic := stackLicenseOntoDevice(db, dev, lic, now)
	dev.LicenseKey = finalLic.Key
	dev.LastLicenseKey = finalLic.Key
	dev.ActivatedAt = now
	db.PutDevice(dev)
	db.PutLicense(finalLic)

	jsonResp(w, map[string]interface{}{"success": true, "status": "active", "expires_at": finalLic.ExpiresAt, "license_key": finalLic.Key, "short_id": hexToShortID(fullID)}, 200, origin)
}

func handleBindQQ(db *DB, nonces *NonceStore, w http.ResponseWriter, body map[string]interface{}, origin string) {
	deviceID := getStr(body, "device_id")
	qq := getStr(body, "qq")
	code := getStr(body, "code")
	nonce := getStr(body, "nonce")

	if deviceID == "" || qq == "" || code == "" || nonce == "" {
		jsonResp(w, map[string]string{"error": "Missing fields"}, 400, origin)
		return
	}

	fullID := resolveDeviceID(db, deviceID)
	if fullID == "" {
		jsonResp(w, map[string]string{"error": "Invalid device_id"}, 400, origin)
		return
	}

	if db.IsBanned(fullID) {
		jsonResp(w, map[string]string{"error": "设备已被封禁"}, 403, origin)
		return
	}

	if !nonces.Validate(nonce) {
		jsonResp(w, map[string]string{"error": "Invalid nonce"}, 400, origin)
		return
	}
	tsInt := int64(getFloat(body, "ts"))
	if signData(fmt.Sprintf("%s:%d", nonce, tsInt)) != getStr(body, "signature") {
		jsonResp(w, map[string]string{"error": "Bad signature"}, 400, origin)
		return
	}

	if !db.ValidateVeriCode(qq, code) {
		jsonResp(w, map[string]string{"error": "验证码无效或已过期"}, 400, origin)
		return
	}

	dev := db.GetDevice(fullID)
	if dev == nil {
		jsonResp(w, map[string]string{"error": "Device not registered"}, 400, origin)
		return
	}

	// Unbind old QQ if any
	if dev.BoundQQ != "" && dev.BoundQQ != qq {
		db.UnbindQQ(fullID)
	}
	db.BindQQ(fullID, qq)
	jsonResp(w, map[string]interface{}{"success": true, "message": "QQ绑定成功"}, 200, origin)
}

func removeDeviceBinding(db *DB, fullID string) (*DeviceRecord, bool) {
	dev := db.GetDevice(fullID)
	if dev == nil {
		return nil, false
	}
	if dev.LicenseKey != "" {
		dev.LastLicenseKey = dev.LicenseKey
		lic := db.GetLicense(dev.LicenseKey)
		if lic != nil {
			filtered := make([]string, 0, len(lic.Devices))
			for _, d := range lic.Devices {
				if d != fullID {
					filtered = append(filtered, d)
				}
			}
			lic.Devices = filtered
			db.PutLicense(lic)
		}
	}
	dev.LicenseKey = ""
	db.PutDevice(dev)
	log.Printf("[device] unbound device=%s license=%s", hexToShortID(fullID), dev.LastLicenseKey)
	return dev, true
}

func handleUnbind(db *DB, w http.ResponseWriter, body map[string]interface{}, origin string) {
	deviceID := getStr(body, "device_id")
	if deviceID == "" {
		jsonResp(w, map[string]string{"error": "Missing device_id"}, 400, origin)
		return
	}
	fullID := resolveDeviceID(db, deviceID)
	if fullID == "" {
		jsonResp(w, map[string]string{"error": "Invalid device_id"}, 400, origin)
		return
	}
	dev, ok := removeDeviceBinding(db, fullID)
	if !ok {
		jsonResp(w, map[string]string{"error": "Device not found"}, 404, origin)
		return
	}
	jsonResp(w, map[string]interface{}{"success": true, "message": "Device unbound", "license_key": dev.LastLicenseKey}, 200, origin)
}

func handleUnbindWithQQ(db *DB, w http.ResponseWriter, body map[string]interface{}, origin string) {
	deviceID := getStr(body, "device_id")
	qq := getStr(body, "qq")
	code := getStr(body, "code")
	if deviceID == "" || qq == "" || code == "" {
		jsonResp(w, map[string]string{"error": "Missing fields"}, 400, origin)
		return
	}
	fullID := resolveDeviceID(db, deviceID)
	if fullID == "" {
		jsonResp(w, map[string]string{"error": "Invalid device_id"}, 400, origin)
		return
	}
	dev := db.GetDevice(fullID)
	if dev == nil {
		jsonResp(w, map[string]string{"error": "Device not found"}, 404, origin)
		return
	}
	if dev.BoundQQ != qq {
		jsonResp(w, map[string]string{"error": "QQ 与设备绑定不一致"}, 403, origin)
		return
	}
	if !db.ValidateVeriCode(qq, code) {
		jsonResp(w, map[string]string{"error": "验证码无效或已过期"}, 400, origin)
		return
	}
	dev, _ = removeDeviceBinding(db, fullID)
	jsonResp(w, map[string]interface{}{"success": true, "message": "设备已解绑", "license_key": dev.LastLicenseKey}, 200, origin)
}

func handleRegister(db *DB, nonces *NonceStore, w http.ResponseWriter, body map[string]interface{}, origin string) {
	deviceID := getStr(body, "device_id")
	if deviceID == "" || len(deviceID) < 8 || len(deviceID) > 64 || !hexRe.MatchString(deviceID) {
		jsonResp(w, map[string]string{"error": "Invalid device_id"}, 400, origin)
		return
	}
	nonce := getStr(body, "nonce")
	if nonce == "" || !nonces.Validate(nonce) {
		jsonResp(w, map[string]string{"error": "Invalid nonce"}, 400, origin)
		return
	}
	tsInt := int64(getFloat(body, "ts"))
	if signData(fmt.Sprintf("%s:%d", nonce, tsInt)) != getStr(body, "signature") {
		jsonResp(w, map[string]string{"error": "Bad signature"}, 400, origin)
		return
	}
	if time.Now().UnixMilli()-tsInt > 5*60*1000 {
		jsonResp(w, map[string]string{"error": "Expired"}, 400, origin)
		return
	}

	shortID := hexToShortID(deviceID)
	db.SetShortIDMapping(shortID, deviceID)

	existing := db.GetDevice(deviceID)
	if existing != nil {
		jsonResp(w, map[string]interface{}{"success": true, "registered": true, "has_license": existing.LicenseKey != "", "short_id": shortID, "banned": db.IsBanned(deviceID)}, 200, origin)
		return
	}

	db.PutDevice(&DeviceRecord{DeviceID: deviceID, RegisteredAt: time.Now().UnixMilli()})
	jsonResp(w, map[string]interface{}{"success": true, "registered": true, "has_license": false, "short_id": shortID}, 200, origin)
}

func handleVerify(db *DB, nonces *NonceStore, w http.ResponseWriter, body map[string]interface{}, origin string) {
	deviceID := getStr(body, "device_id")
	nonce := getStr(body, "nonce")
	if deviceID == "" || nonce == "" {
		jsonResp(w, map[string]string{"error": "Missing fields"}, 400, origin)
		return
	}
	if !nonces.Validate(nonce) {
		jsonResp(w, map[string]string{"error": "Invalid nonce"}, 400, origin)
		return
	}
	tsInt := int64(getFloat(body, "ts"))
	if signData(fmt.Sprintf("%s:%d", nonce, tsInt)) != getStr(body, "signature") {
		jsonResp(w, map[string]string{"error": "Bad signature"}, 400, origin)
		return
	}
	if time.Now().UnixMilli()-tsInt > 5*60*1000 {
		jsonResp(w, map[string]string{"error": "Expired"}, 400, origin)
		return
	}

	fullID := resolveDeviceID(db, deviceID)
	if fullID == "" {
		jsonResp(w, map[string]interface{}{"valid": false, "status": "new"}, 200, origin)
		return
	}
	if db.IsBanned(fullID) {
		jsonResp(w, map[string]interface{}{"valid": false, "status": "banned", "short_id": hexToShortID(fullID)}, 200, origin)
		return
	}

	dev := db.GetDevice(fullID)
	if dev == nil {
		jsonResp(w, map[string]interface{}{"valid": false, "status": "new", "short_id": hexToShortID(fullID)}, 200, origin)
		return
	}

	var lic *LicenseRecord
	if dev.LicenseKey != "" {
		lic = db.GetLicense(dev.LicenseKey)
	}
	status := getLicenseStatus(lic)
	expiresAt := int64(0)
	licenseKey := ""
	if lic != nil {
		expiresAt = lic.ExpiresAt
		licenseKey = lic.Key
	}
	lastVerified := time.Now().UnixMilli()
	resp := map[string]interface{}{
		"valid":            status == "active" || status == "grace",
		"status":           status,
		"device_id":        fullID,
		"short_id":         hexToShortID(fullID),
		"last_verified":    lastVerified,
		"server_signature": signLicensePayload(status, fullID, licenseKey, expiresAt, lastVerified),
	}
	if lic != nil {
		resp["expires_at"] = lic.ExpiresAt
		resp["plan_name"] = lic.PlanName
		resp["license_key"] = lic.Key
	}
	jsonResp(w, resp, 200, origin)
}

func handleSendCode(db *DB, w http.ResponseWriter, body map[string]interface{}, origin string) {
	qq := getStr(body, "qq")
	if qq == "" || len(qq) < 5 || len(qq) > 15 {
		jsonResp(w, map[string]string{"error": "Invalid QQ number"}, 400, origin)
		return
	}

	code := randomCode(6)
	db.SetVeriCode(qq, code)

	if cfg.SMTP.User != "" && cfg.SMTP.Password != "" {
		if err := sendVerifyEmail(qq, code); err != nil {
			log.Printf("[email] send to %s@qq.com failed: %v", qq, err)
			jsonResp(w, map[string]string{"error": "邮件发送失败，请检查SMTP配置"}, 500, origin)
			return
		}
		jsonResp(w, map[string]interface{}{"success": true, "message": "验证码已发送到 " + qq + "@qq.com"}, 200, origin)
	} else {
		// SMTP not configured: return code in response (dev mode)
		log.Printf("[dev] verification code for %s: %s", qq, code)
		jsonResp(w, map[string]interface{}{"success": true, "message": "验证码已生成(开发模式)", "dev_code": code}, 200, origin)
	}
}

func handleLogin(db *DB, w http.ResponseWriter, body map[string]interface{}, origin string) {
	qq := getStr(body, "qq")
	code := getStr(body, "code")
	if qq == "" || code == "" {
		jsonResp(w, map[string]string{"error": "Missing QQ or code"}, 400, origin)
		return
	}

	if !db.ValidateVeriCode(qq, code) {
		jsonResp(w, map[string]string{"error": "验证码无效或已过期"}, 400, origin)
		return
	}

	token := db.CreateSession(qq)
	devices := db.GetDevicesByQQ(qq)
	jsonResp(w, map[string]interface{}{"success": true, "token": token, "qq": qq, "devices": devices}, 200, origin)
}

func handleMyDevices(db *DB, w http.ResponseWriter, r *http.Request, origin string) {
	token := r.Header.Get("X-Session-Token")
	session := db.GetSession(token)
	if session == nil {
		jsonResp(w, map[string]string{"error": "未登录或会话已过期"}, 401, origin)
		return
	}

	deviceIDs := db.GetDevicesByQQ(session.QQ)
	var devices []map[string]interface{}
	for _, id := range deviceIDs {
		dev := db.GetDevice(id)
		if dev == nil {
			continue
		}
		info := map[string]interface{}{
			"device_id":    dev.DeviceID,
			"short_id":     hexToShortID(dev.DeviceID),
			"license_key":  dev.LicenseKey,
			"activated_at": dev.ActivatedAt,
			"banned":       db.IsBanned(id),
		}
		if dev.LicenseKey != "" {
			lic := db.GetLicense(dev.LicenseKey)
			if lic != nil {
				info["license_status"] = getLicenseStatus(lic)
				info["expires_at"] = lic.ExpiresAt
				info["plan_name"] = lic.PlanName
				info["max_swaps"] = lic.MaxSwaps
				info["swap_count"] = lic.SwapCount
				info["swaps_remaining"] = lic.MaxSwaps - lic.SwapCount
			}
		}
		devices = append(devices, info)
	}
	jsonResp(w, map[string]interface{}{"qq": session.QQ, "devices": devices}, 200, origin)
}

func handleUnbindDevice(db *DB, w http.ResponseWriter, r *http.Request, body map[string]interface{}, origin string) {
	token := r.Header.Get("X-Session-Token")
	session := db.GetSession(token)
	if session == nil {
		jsonResp(w, map[string]string{"error": "未登录"}, 401, origin)
		return
	}

	deviceID := getStr(body, "device_id")
	fullID := resolveDeviceID(db, deviceID)
	if fullID == "" {
		jsonResp(w, map[string]string{"error": "Invalid device_id"}, 400, origin)
		return
	}

	dev := db.GetDevice(fullID)
	if dev == nil {
		jsonResp(w, map[string]string{"error": "Device not found"}, 404, origin)
		return
	}
	if dev.BoundQQ != session.QQ {
		jsonResp(w, map[string]string{"error": "无权操作此设备"}, 403, origin)
		return
	}

	dev, _ = removeDeviceBinding(db, fullID)
	jsonResp(w, map[string]interface{}{"success": true, "message": "设备已解绑", "license_key": dev.LastLicenseKey}, 200, origin)
}

func handleSwapDevice(db *DB, w http.ResponseWriter, r *http.Request, body map[string]interface{}, origin string) {
	token := r.Header.Get("X-Session-Token")
	session := db.GetSession(token)
	if session == nil {
		jsonResp(w, map[string]string{"error": "未登录"}, 401, origin)
		return
	}

	oldDeviceID := getStr(body, "old_device_id")
	newDeviceID := getStr(body, "new_device_id")
	if oldDeviceID == "" || newDeviceID == "" {
		jsonResp(w, map[string]string{"error": "Missing device_id"}, 400, origin)
		return
	}

	oldFull := resolveDeviceID(db, oldDeviceID)
	newFull := resolveDeviceID(db, newDeviceID)
	if oldFull == "" || newFull == "" {
		jsonResp(w, map[string]string{"error": "Invalid device_id"}, 400, origin)
		return
	}
	if oldFull == newFull {
		jsonResp(w, map[string]string{"error": "新旧设备不能相同"}, 400, origin)
		return
	}

	oldDev := db.GetDevice(oldFull)
	if oldDev == nil {
		jsonResp(w, map[string]string{"error": "原设备不存在"}, 404, origin)
		return
	}
	if oldDev.BoundQQ != session.QQ {
		jsonResp(w, map[string]string{"error": "无权操作此设备"}, 403, origin)
		return
	}

	if oldDev.LicenseKey == "" {
		jsonResp(w, map[string]string{"error": "原设备未激活"}, 400, origin)
		return
	}

	lic := db.GetLicense(oldDev.LicenseKey)
	if lic == nil {
		jsonResp(w, map[string]string{"error": "卡密不存在"}, 400, origin)
		return
	}
	if lic.SwapCount >= lic.MaxSwaps {
		jsonResp(w, map[string]string{"error": "换绑次数已用完"}, 403, origin)
		return
	}

	// 检查新设备是否已绑定其他卡密
	newDev := db.GetDevice(newFull)
	if newDev != nil && newDev.LicenseKey != "" && newDev.LicenseKey != oldDev.LicenseKey {
		jsonResp(w, map[string]string{"error": "新设备已绑定其他卡密"}, 400, origin)
		return
	}

	// 从旧设备移除
	filtered := make([]string, 0, len(lic.Devices))
	for _, d := range lic.Devices {
		if d != oldFull {
			filtered = append(filtered, d)
		}
	}
	lic.Devices = filtered

	// 添加新设备
	lic.Devices = append(lic.Devices, newFull)
	lic.SwapCount++
	db.PutLicense(lic)

	// 注册新设备
	if newDev == nil {
		newDev = &DeviceRecord{DeviceID: newFull, RegisteredAt: time.Now().UnixMilli()}
		db.SetShortIDMapping(hexToShortID(newFull), newFull)
	}
	newDev.LicenseKey = oldDev.LicenseKey
	newDev.LastLicenseKey = oldDev.LicenseKey
	newDev.ActivatedAt = time.Now().UnixMilli()
	newDev.BoundQQ = session.QQ
	db.PutDevice(newDev)

	// 清理旧设备
	db.UnbindQQ(oldFull)
	oldDev.LastLicenseKey = oldDev.LicenseKey
	oldDev.LicenseKey = ""
	oldDev.BoundQQ = ""
	db.PutDevice(oldDev)

	jsonResp(w, map[string]interface{}{
		"success":         true,
		"message":         "换绑成功",
		"swaps_remaining": lic.MaxSwaps - lic.SwapCount,
	}, 200, origin)
}

func handleDeviceInfo(db *DB, w http.ResponseWriter, deviceID, origin string) {
	if deviceID == "" {
		jsonResp(w, map[string]string{"error": "Missing device_id"}, 400, origin)
		return
	}
	fullID := resolveDeviceID(db, deviceID)
	if fullID == "" {
		jsonResp(w, map[string]interface{}{"registered": false}, 200, origin)
		return
	}
	dev := db.GetDevice(fullID)
	if dev == nil {
		jsonResp(w, map[string]interface{}{"registered": false, "device_id": fullID, "short_id": hexToShortID(fullID), "banned": db.IsBanned(fullID)}, 200, origin)
		return
	}
	resp := map[string]interface{}{"registered": true, "device_id": dev.DeviceID, "short_id": hexToShortID(dev.DeviceID), "license_key": dev.LicenseKey, "activated_at": dev.ActivatedAt, "bound_qq": dev.BoundQQ, "banned": db.IsBanned(fullID)}
	if dev.LicenseKey != "" {
		if lic := db.GetLicense(dev.LicenseKey); lic != nil {
			resp["status"] = getLicenseStatus(lic)
			resp["expires_at"] = lic.ExpiresAt
			resp["plan_name"] = lic.PlanName
			resp["max_swaps"] = lic.MaxSwaps
			resp["swap_count"] = lic.SwapCount
			resp["swaps_remaining"] = lic.MaxSwaps - lic.SwapCount
		}
	}
	jsonResp(w, resp, 200, origin)
}

func handleLookupDevice(db *DB, w http.ResponseWriter, body map[string]interface{}, origin string) {
	id := strings.TrimSpace(getStr(body, "device_id"))
	if id == "" {
		jsonResp(w, map[string]string{"error": "Missing device_id"}, 400, origin)
		return
	}
	upper := strings.ToUpper(id)
	if len(upper) >= 6 && len(upper) <= 7 && shortIDRe.MatchString(upper) {
		fullID := db.ResolveShortID(upper)
		if fullID != "" {
			dev := db.GetDevice(fullID)
			jsonResp(w, map[string]interface{}{"found": true, "device_id": fullID, "short_id": upper, "registered": dev != nil, "banned": db.IsBanned(fullID)}, 200, origin)
			return
		}
		jsonResp(w, map[string]interface{}{"found": false}, 200, origin)
		return
	}
	if len(id) >= 8 && hexRe.MatchString(id) {
		dev := db.GetDevice(id)
		jsonResp(w, map[string]interface{}{"found": dev != nil, "device_id": id, "short_id": hexToShortID(id), "banned": db.IsBanned(id)}, 200, origin)
		return
	}
	jsonResp(w, map[string]interface{}{"found": false, "message": "Invalid ID"}, 200, origin)
}

// --- Admin ---

func handleAdmin(db *DB, w http.ResponseWriter, r *http.Request, path, origin string) {
	endpoint := strings.TrimPrefix(path, "/admin")
	body := map[string]interface{}{}
	if r.Method == "POST" {
		body = readBody(r)
	}

	switch endpoint {
	case "/stats":
		handleAdminStats(db, w, origin)
	case "/devices":
		handleAdminDevices(db, w, body, origin)
	case "/generate":
		handleAdminGenerate(db, w, body, origin)
	case "/list-keys":
		handleAdminListKeys(db, w, body, origin)
	case "/revoke":
		handleAdminRevoke(db, w, body, origin)
	case "/ban":
		handleAdminBan(db, w, body, origin)
	case "/unban":
		handleAdminUnban(db, w, body, origin)
	case "/list-banned":
		handleAdminListBanned(db, w, origin)
	case "/plans":
		handleAdminPlans(w, origin)
	case "/payments":
		handleAdminPayments(db, w, body, origin)
	case "/delete-payment":
		handleAdminDeletePayment(db, w, body, origin)
	case "/update-device":
		handleAdminUpdateDevice(db, w, body, origin)
	case "/purge":
		handleAdminPurge(db, w, origin)
	default:
		jsonResp(w, map[string]string{"error": "Not Found"}, 404, origin)
	}
}

func handleAdminStats(db *DB, w http.ResponseWriter, origin string) {
	licenses := db.ListLicenses()
	devices := db.ListDevices()
	banned := db.ListBanned()
	payments := db.ListPayments()
	now := time.Now().UnixMilli()
	tk, ak, uk, rk, ek, gk := len(licenses), 0, 0, 0, 0, 0
	pendingPayments, paidPayments := 0, 0
	paidAmount := 0.0
	boundQQ := map[string]bool{}
	trialActive := 0
	for _, l := range licenses {
		if l.Revoked {
			rk++
			continue
		}
		if len(l.Devices) == 0 {
			uk++
			continue
		}
		status := getLicenseStatus(l)
		if status == "active" {
			ak++
		} else if status == "grace" {
			gk++
		} else {
			ek++
		}
	}
	for _, d := range devices {
		if d.BoundQQ != "" {
			boundQQ[d.BoundQQ] = true
		}
		if start := db.GetTrialStart(d.DeviceID); start > 0 && now < start+int64(cfg.TrialDurationHrs)*3600*1000 {
			trialActive++
		}
	}
	for _, p := range payments {
		if p.Status == "paid" {
			paidPayments++
			if v, err := strconv.ParseFloat(p.Money, 64); err == nil {
				paidAmount += v
			}
		} else {
			pendingPayments++
		}
	}
	jsonResp(w, map[string]interface{}{
		"total_keys": tk, "active_keys": ak, "unused_keys": uk, "revoked_keys": rk,
		"expired_keys": ek, "grace_keys": gk, "total_devices": len(devices), "banned_devices": len(banned),
		"trial_devices": trialActive, "bound_accounts": len(boundQQ), "pending_payments": pendingPayments,
		"paid_payments": paidPayments, "paid_amount": fmt.Sprintf("%.2f", paidAmount),
	}, 200, origin)
}

func handleAdminDevices(db *DB, w http.ResponseWriter, body map[string]interface{}, origin string) {
	devices := db.ListDevices()
	sort.Slice(devices, func(i, j int) bool { return devices[i].ActivatedAt > devices[j].ActivatedAt })
	limit := int(getFloat(body, "limit"))
	if limit <= 0 {
		limit = 50
	}
	if limit > len(devices) {
		limit = len(devices)
	}
	jsonResp(w, map[string]interface{}{"devices": devices[:limit], "list_complete": limit == len(devices)}, 200, origin)
}

func handleAdminGenerate(db *DB, w http.ResponseWriter, body map[string]interface{}, origin string) {
	count := int(getFloat(body, "count"))
	if count <= 0 {
		count = 1
	}
	if count > 500 {
		count = 500
	}
	planName := getStr(body, "plan")
	durationDays := int(getFloat(body, "duration_days"))
	if durationDays == 0 {
		durationDays = 30
	}
	maxDevices := int(getFloat(body, "max_devices"))
	if maxDevices <= 0 {
		maxDevices = 1
	}
	maxSwaps := int(getFloat(body, "max_swaps"))
	if maxSwaps <= 0 {
		maxSwaps = 3
	}

	// 按套餐名自动设置天数
	switch planName {
	case "week":
		durationDays = 7
	case "month":
		durationDays = 30
	case "year":
		durationDays = 365
	case "perm":
		durationDays = -1
	}

	now := time.Now().UnixMilli()
	var generated []*LicenseRecord
	for i := 0; i < count; i++ {
		key := formatKey(randomHex(16))
		var exp int64
		if durationDays == -1 {
			exp = -1
		} else {
			exp = now + int64(durationDays)*86400000
		}
		lic := &LicenseRecord{Key: key, PlanName: planName, DurationDays: durationDays, MaxDevices: maxDevices, MaxSwaps: maxSwaps, ExpiresAt: exp, Devices: []string{}, CreatedAt: now}
		db.PutLicense(lic)
		generated = append(generated, lic)
	}
	jsonResp(w, map[string]interface{}{"success": true, "count": len(generated), "keys": generated}, 200, origin)
}

func handleAdminListKeys(db *DB, w http.ResponseWriter, body map[string]interface{}, origin string) {
	licenses := db.ListLicenses()
	sort.Slice(licenses, func(i, j int) bool { return licenses[i].CreatedAt > licenses[j].CreatedAt })
	limit := int(getFloat(body, "limit"))
	if limit <= 0 {
		limit = 50
	}
	if limit > len(licenses) {
		limit = len(licenses)
	}
	type KI struct {
		Key          string   `json:"key"`
		PlanName     string   `json:"plan_name"`
		DurationDays int      `json:"duration_days"`
		MaxDevices   int      `json:"max_devices"`
		MaxSwaps     int      `json:"max_swaps"`
		SwapCount    int      `json:"swap_count"`
		ExpiresAt    int64    `json:"expires_at"`
		Devices      []string `json:"devices"`
		CreatedAt    int64    `json:"created_at"`
		Status       string   `json:"status"`
	}
	var keys []KI
	for _, l := range licenses[:limit] {
		s := "unused"
		if l.Revoked {
			s = "revoked"
		} else if len(l.Devices) > 0 {
			s = getLicenseStatus(l)
		}
		keys = append(keys, KI{l.Key, l.PlanName, l.DurationDays, l.MaxDevices, l.MaxSwaps, l.SwapCount, l.ExpiresAt, l.Devices, l.CreatedAt, s})
	}
	jsonResp(w, map[string]interface{}{"keys": keys, "list_complete": limit == len(licenses)}, 200, origin)
}

func handleAdminPayments(db *DB, w http.ResponseWriter, body map[string]interface{}, origin string) {
	payments := db.ListPayments()
	sort.Slice(payments, func(i, j int) bool { return payments[i].CreatedAt > payments[j].CreatedAt })
	limit := int(getFloat(body, "limit"))
	if limit <= 0 {
		limit = 50
	}
	if limit > len(payments) {
		limit = len(payments)
	}
	jsonResp(w, map[string]interface{}{"payments": payments[:limit], "list_complete": limit == len(payments)}, 200, origin)
}

func handleAdminDeletePayment(db *DB, w http.ResponseWriter, body map[string]interface{}, origin string) {
	outTradeNo := getStr(body, "out_trade_no")
	if outTradeNo == "" {
		jsonResp(w, map[string]string{"error": "Missing out_trade_no"}, 400, origin)
		return
	}
	order := db.GetPayment(outTradeNo)
	if order == nil {
		jsonResp(w, map[string]string{"error": "Order not found"}, 404, origin)
		return
	}
	if order.Status == "paid" {
		jsonResp(w, map[string]string{"error": "已支付订单不能删除"}, 400, origin)
		return
	}
	db.DeletePayment(outTradeNo)
	log.Printf("[admin] deleted pending payment order=%s device=%s", outTradeNo, order.ShortID)
	jsonResp(w, map[string]interface{}{"success": true}, 200, origin)
}

func handleAdminUpdateDevice(db *DB, w http.ResponseWriter, body map[string]interface{}, origin string) {
	deviceID := getStr(body, "device_id")
	fullID := resolveDeviceID(db, deviceID)
	if fullID == "" {
		jsonResp(w, map[string]string{"error": "Invalid device_id"}, 400, origin)
		return
	}
	dev := db.GetDevice(fullID)
	if dev == nil {
		jsonResp(w, map[string]string{"error": "Device not found"}, 404, origin)
		return
	}
	if qq := getStr(body, "bound_qq"); qq != "" {
		db.BindQQ(fullID, qq)
		dev.BoundQQ = qq
	}
	if licenseKey := getStr(body, "license_key"); licenseKey != "" {
		if lic := db.GetLicense(licenseKey); lic == nil {
			jsonResp(w, map[string]string{"error": "License not found"}, 404, origin)
			return
		}
		dev.LicenseKey = licenseKey
		dev.LastLicenseKey = licenseKey
		dev.ActivatedAt = time.Now().UnixMilli()
		db.PutDevice(dev)
	}
	log.Printf("[admin] updated device=%s qq=%s license=%s", hexToShortID(fullID), dev.BoundQQ, dev.LicenseKey)
	jsonResp(w, map[string]interface{}{"success": true, "device": dev}, 200, origin)
}

func handleAdminRevoke(db *DB, w http.ResponseWriter, body map[string]interface{}, origin string) {
	key := getStr(body, "key")
	if key == "" {
		jsonResp(w, map[string]string{"error": "Missing key"}, 400, origin)
		return
	}
	lic := db.GetLicense(key)
	if lic == nil {
		jsonResp(w, map[string]string{"error": "Key not found"}, 404, origin)
		return
	}
	lic.Revoked = true
	db.PutLicense(lic)
	jsonResp(w, map[string]interface{}{"success": true}, 200, origin)
}

func handleAdminBan(db *DB, w http.ResponseWriter, body map[string]interface{}, origin string) {
	deviceID := getStr(body, "device_id")
	fullID := resolveDeviceID(db, deviceID)
	if fullID == "" {
		jsonResp(w, map[string]string{"error": "Invalid device_id"}, 400, origin)
		return
	}
	db.BanDevice(fullID)
	jsonResp(w, map[string]interface{}{"success": true, "message": "设备已封禁", "device_id": fullID}, 200, origin)
}

func handleAdminUnban(db *DB, w http.ResponseWriter, body map[string]interface{}, origin string) {
	deviceID := getStr(body, "device_id")
	fullID := resolveDeviceID(db, deviceID)
	if fullID == "" {
		jsonResp(w, map[string]string{"error": "Invalid device_id"}, 400, origin)
		return
	}
	db.UnbanDevice(fullID)
	jsonResp(w, map[string]interface{}{"success": true, "message": "设备已解封", "device_id": fullID}, 200, origin)
}

func handleAdminListBanned(db *DB, w http.ResponseWriter, origin string) {
	banned := db.ListBanned()
	var list []map[string]interface{}
	for id, t := range banned {
		list = append(list, map[string]interface{}{"device_id": id, "short_id": hexToShortID(id), "banned_at": t})
	}
	jsonResp(w, map[string]interface{}{"banned": list, "total": len(list)}, 200, origin)
}

func handleAdminPlans(w http.ResponseWriter, origin string) {
	plans := []map[string]interface{}{
		{"name": "week", "label": "周卡", "days": 7, "price": 2, "max_swaps": 3},
		{"name": "month", "label": "月卡", "days": 30, "price": 8, "max_swaps": 3},
		{"name": "year", "label": "年卡", "days": 365, "price": 30, "max_swaps": 3},
		{"name": "perm", "label": "永久", "days": -1, "price": 50, "max_swaps": 3},
	}
	jsonResp(w, map[string]interface{}{"plans": plans}, 200, origin)
}

func handleAdminPurge(db *DB, w http.ResponseWriter, origin string) {
	db.mu.Lock()
	d := map[string]int{"devices": len(db.devices), "licenses": len(db.licenses), "shortIds": len(db.sidMap), "trials": len(db.trials), "banned": len(db.banned)}
	db.devices = make(map[string]*DeviceRecord)
	db.licenses = make(map[string]*LicenseRecord)
	db.sidMap = make(map[string]string)
	db.trials = make(map[string]int64)
	db.banned = make(map[string]int64)
	db.qqDevices = make(map[string][]string)
	db.saveDevices()
	db.saveLicenses()
	db.saveSidMap()
	db.saveTrials()
	db.saveBanned()
	db.saveQQDevices()
	db.mu.Unlock()
	jsonResp(w, map[string]interface{}{"success": true, "deleted": d}, 200, origin)
}

// --- Bilibili Video Stream Proxy ---

var wbiMixinKeyEncTab = []int{
	46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35,
	27, 43, 5, 49, 33, 9, 42, 19, 29, 28, 14, 39, 12, 38, 41, 13,
	37, 48, 7, 16, 24, 55, 40, 61, 26, 17, 0, 1, 60, 51, 30, 4,
	22, 25, 54, 21, 56, 59, 6, 63, 57, 62, 11, 36, 20, 34, 44, 52,
}

var (
	biliImgKey    string
	biliSubKey    string
	biliKeysExpAt int64
	biliKeysMu    sync.Mutex
)

func biliGetWbiMixinKey(raw string) string {
	var b strings.Builder
	for _, i := range wbiMixinKeyEncTab {
		if i < len(raw) {
			b.WriteByte(raw[i])
		}
	}
	s := b.String()
	if len(s) > 32 {
		s = s[:32]
	}
	return s
}

func biliFetchWbiKeys(cookie string) (imgKey, subKey string, err error) {
	req, err := http.NewRequest("GET", "https://api.bilibili.com/x/web-interface/nav", nil)
	if err != nil {
		return "", "", err
	}
	req.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36")
	req.Header.Set("Referer", "https://www.bilibili.com")
	if cookie != "" {
		req.Header.Set("Cookie", cookie)
	}
	resp, err := (&http.Client{Timeout: 15 * time.Second}).Do(req)
	if err != nil {
		return "", "", err
	}
	defer resp.Body.Close()
	body, _ := io.ReadAll(resp.Body)
	var parsed struct {
		Data struct {
			WbiImg struct {
				ImgURL string `json:"img_url"`
				SubURL string `json:"sub_url"`
			} `json:"wbi_img"`
		} `json:"data"`
	}
	if err := json.Unmarshal(body, &parsed); err != nil {
		return "", "", fmt.Errorf("nav parse error: %w", err)
	}
	img := parsed.Data.WbiImg.ImgURL
	sub := parsed.Data.WbiImg.SubURL
	if img == "" || sub == "" {
		return "", "", fmt.Errorf("wbi_img missing in nav response")
	}
	// extract filename without extension: https://i0.hdslb.com/bfs/wbi/xxx.png -> xxx
	extractKey := func(u string) string {
		parts := strings.Split(u, "/")
		if len(parts) == 0 {
			return ""
		}
		name := parts[len(parts)-1]
		if idx := strings.LastIndex(name, "."); idx > 0 {
			return name[:idx]
		}
		return name
	}
	return extractKey(img), extractKey(sub), nil
}

func biliGetWbiKeys(cookie string) (string, string, error) {
	biliKeysMu.Lock()
	defer biliKeysMu.Unlock()
	now := time.Now().Unix()
	if biliImgKey != "" && now < biliKeysExpAt {
		return biliImgKey, biliSubKey, nil
	}
	img, sub, err := biliFetchWbiKeys(cookie)
	if err != nil {
		if biliImgKey != "" {
			return biliImgKey, biliSubKey, nil
		}
		return "", "", err
	}
	biliImgKey = img
	biliSubKey = sub
	biliKeysExpAt = now + 4*3600 // cache 4 hours
	log.Printf("[bilibili] wbi keys refreshed: img=%s sub=%s", img, sub)
	return img, sub, nil
}

func biliSignWbiParams(params url.Values, imgKey, subKey string) url.Values {
	mixinKey := biliGetWbiMixinKey(imgKey + subKey)
	params.Set("wts", strconv.FormatInt(time.Now().Unix(), 10))
	// sort by key
	keys := make([]string, 0, len(params))
	for k := range params {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	var buf strings.Builder
	for i, k := range keys {
		if i > 0 {
			buf.WriteByte('&')
		}
		val := params.Get(k)
		// filter special chars
		val = strings.NewReplacer("'", "", "!", "", "(", "", ")", "", "*", "").Replace(val)
		buf.WriteString(url.QueryEscape(k))
		buf.WriteByte('=')
		buf.WriteString(url.QueryEscape(val))
	}
	h := md5.Sum([]byte(buf.String() + mixinKey))
	params.Set("w_rid", hex.EncodeToString(h[:]))
	return params
}

func biliAPIGet(apiPath string, params url.Values, cookie string) ([]byte, error) {
	imgKey, subKey, err := biliGetWbiKeys(cookie)
	if err != nil {
		log.Printf("[bilibili] wbi key fetch failed: %v, trying without signing", err)
	} else {
		params = biliSignWbiParams(params, imgKey, subKey)
	}
	apiURL := "https://api.bilibili.com" + apiPath + "?" + params.Encode()
	req, err := http.NewRequest("GET", apiURL, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36")
	req.Header.Set("Referer", "https://www.bilibili.com")
	req.Header.Set("Origin", "https://www.bilibili.com")
	if cookie != "" {
		req.Header.Set("Cookie", cookie)
	}
	resp, err := (&http.Client{Timeout: 30 * time.Second}).Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	return io.ReadAll(resp.Body)
}

func handleBilibiliStream(w http.ResponseWriter, r *http.Request) {
	bvid := r.URL.Query().Get("bvid")
	cidStr := r.URL.Query().Get("cid")
	quality := r.URL.Query().Get("quality")
	cookie := r.Header.Get("X-Bili-Cookie")
	if cookie == "" {
		cookie = r.URL.Query().Get("cookie")
	}
	if bvid == "" || cidStr == "" {
		http.Error(w, `{"error":"missing bvid or cid"}`, 400)
		return
	}
	cid, _ := strconv.ParseInt(cidStr, 10, 64)
	if cid <= 0 {
		http.Error(w, `{"error":"invalid cid"}`, 400)
		return
	}
	if quality == "" {
		quality = "80"
	}

	log.Printf("[bilibili] stream request bvid=%s cid=%d quality=%s", bvid, cid, quality)

	// 1. Resolve playurl
	params := url.Values{
		"bvid":  {bvid},
		"cid":   {cidStr},
		"qn":    {quality},
		"fnval": {"0"}, // durl format, single MP4
		"fourk": {"1"},
	}
	raw, err := biliAPIGet("/x/player/wbi/playurl", params, cookie)
	if err != nil {
		log.Printf("[bilibili] playurl api error: %v", err)
		http.Error(w, `{"error":"playurl api failed"}`, 502)
		return
	}

	var playResp struct {
		Code int `json:"code"`
		Data struct {
			Durl []struct {
				URL  string `json:"url"`
				Size int64  `json:"size"`
			} `json:"durl"`
			Dash struct {
				Video []struct {
					BaseURL string `json:"baseUrl"`
					ID      int    `json:"id"`
				} `json:"video"`
				Audio []struct {
					BaseURL string `json:"baseUrl"`
				} `json:"audio"`
			} `json:"dash"`
		} `json:"data"`
		Message string `json:"message"`
	}
	if err := json.Unmarshal(raw, &playResp); err != nil {
		log.Printf("[bilibili] playurl parse error: %v, raw=%s", err, string(raw[:min(len(raw), 500)]))
		http.Error(w, `{"error":"playurl parse failed"}`, 502)
		return
	}
	if playResp.Code != 0 {
		log.Printf("[bilibili] playurl code=%d msg=%s", playResp.Code, playResp.Message)
		http.Error(w, fmt.Sprintf(`{"error":"bilibili api error: %s"}`, playResp.Message), 502)
		return
	}

	// 2. Pick video URL (prefer durl, fallback to dash)
	videoURL := ""
	if len(playResp.Data.Durl) > 0 {
		videoURL = playResp.Data.Durl[0].URL
	} else if len(playResp.Data.Dash.Video) > 0 {
		videoURL = playResp.Data.Dash.Video[0].BaseURL
	}
	if videoURL == "" {
		http.Error(w, `{"error":"no stream url found"}`, 502)
		return
	}

	log.Printf("[bilibili] resolved stream url len=%d", len(videoURL))

	// 3. Proxy the video stream with Range support
	biliProxyStream(w, r, videoURL, cookie)
}

func biliProxyStream(w http.ResponseWriter, clientReq *http.Request, videoURL, cookie string) {
	req, err := http.NewRequest("GET", videoURL, nil)
	if err != nil {
		http.Error(w, `{"error":"proxy request error"}`, 502)
		return
	}
	req.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36")
	req.Header.Set("Referer", "https://www.bilibili.com")
	req.Header.Set("Origin", "https://www.bilibili.com")
	if cookie != "" {
		req.Header.Set("Cookie", cookie)
	}
	// Forward Range header from client for resume support
	if rh := clientReq.Header.Get("Range"); rh != "" {
		req.Header.Set("Range", rh)
	}

	transport := &http.Transport{
		TLSClientConfig: &tls.Config{InsecureSkipVerify: true},
	}
	resp, err := transport.RoundTrip(req)
	if err != nil {
		log.Printf("[bilibili] proxy fetch error: %v", err)
		http.Error(w, `{"error":"stream fetch failed"}`, 502)
		return
	}
	defer resp.Body.Close()

	// Copy response headers
	for _, h := range []string{"Content-Type", "Content-Length", "Content-Range", "Accept-Ranges", "ETag", "Last-Modified"} {
		if v := resp.Header.Get(h); v != "" {
			w.Header().Set(h, v)
		}
	}
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.Header().Set("Access-Control-Allow-Headers", "Range")
	w.Header().Set("Access-Control-Expose-Headers", "Content-Range, Content-Length, Accept-Ranges")

	// Set Accept-Ranges if not present (announce we support range requests)
	if w.Header().Get("Accept-Ranges") == "" {
		w.Header().Set("Accept-Ranges", "bytes")
	}

	w.WriteHeader(resp.StatusCode)

	// Stream with 64KB buffer
	buf := make([]byte, 64*1024)
	io.CopyBuffer(w, resp.Body, buf)
	log.Printf("[bilibili] proxy complete status=%d", resp.StatusCode)
}
