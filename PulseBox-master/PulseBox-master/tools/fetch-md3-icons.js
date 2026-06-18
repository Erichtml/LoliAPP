const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const https = require('https');

const iconsDir = path.resolve(__dirname, '../ui/src/images/icons');
const RESOLUTION = 256;

const MD3_MAP = {
    search: 'search',
    player: 'play_circle',
    play: 'play_arrow',
    pause_circle: 'pause_circle',
    ai: 'smart_toy',
    device: 'smartphone',
    settings: 'settings',
    download: 'download',
    info: 'info',
    folder: 'folder',
    close: 'close',
    skip_previous: 'skip_previous',
    skip_next: 'skip_next',
    repeat: 'repeat',
    repeat_one: 'repeat_one',
    shuffle: 'shuffle',
    music: 'library_music',
    file: 'insert_drive_file',
    file_text: 'description',
    file_code: 'code',
    file_image: 'image',
    file_archive: 'folder_zip',
    file_app: 'android',
    file_video: 'movie',
    file_audio: 'audio_file',
    fast_rewind: 'fast_rewind',
    fast_forward: 'fast_forward',
    list_seq: 'low_priority',
    open_in_new: 'open_in_new',
    edit: 'edit',
    delete: 'delete',
    history: 'history',
    comment: 'comment',
    refresh: 'refresh',
    timer: 'timer',
    headphone: 'headphones',
    thumb_up: 'thumb_up',
    monetization_on: 'monetization_on',
    favorite: 'favorite',
    bookmark: 'bookmark',
    account_circle: 'account_circle',
    menu: 'menu',
    queue_music: 'queue_music'
};

function fetchSvg(iconName) {
    return new Promise((resolve, reject) => {
        // Material Symbols Outlined
        const url = `https://fonts.gstatic.com/s/i/short-term/release/materialsymbolsoutlined/${iconName}/default/24px.svg`;
        https.get(url, (res) => {
            if (res.statusCode !== 200) {
                // fallback to materialicons if symbol not found
                const fallbackUrl = `https://fonts.gstatic.com/s/i/materialicons/${iconName}/v15/24px.svg`;
                https.get(fallbackUrl, (fallbackRes) => {
                    if (fallbackRes.statusCode !== 200) {
                        reject(new Error(`Failed to fetch ${iconName}, status: ${fallbackRes.statusCode}`));
                        return;
                    }
                    let data = '';
                    fallbackRes.on('data', (chunk) => { data += chunk; });
                    fallbackRes.on('end', () => resolve(data));
                }).on('error', reject);
                return;
            }
            let data = '';
            res.on('data', (chunk) => { data += chunk; });
            res.on('end', () => resolve(data));
        }).on('error', reject);
    });
}

async function processIcons() {
    if (!fs.existsSync(iconsDir)) {
        fs.mkdirSync(iconsDir, { recursive: true });
    }

    for (const [targetName, md3Name] of Object.entries(MD3_MAP)) {
        try {
            let svgContent = await fetchSvg(md3Name);
            
            // The default SVG might be black or currentColor. Let's force it to white.
            svgContent = svgContent.replace(/fill="[^"]*"/g, '');
            // We can wrap it to force white fill
            svgContent = svgContent.replace('<svg', '<svg fill="#ffffff"');

            // Save SVG just in case
            // fs.writeFileSync(path.join(iconsDir, `${targetName}.svg`), svgContent);

            // Convert to PNG using sharp
            const targetPath = path.join(iconsDir, `${targetName}.png`);
            await sharp(Buffer.from(svgContent))
                .resize(RESOLUTION, RESOLUTION)
                .png()
                .toFile(targetPath);
            
        } catch (e) {
            console.error(`Error processing ${targetName}:`, e.message);
        }
    }
}

processIcons();
