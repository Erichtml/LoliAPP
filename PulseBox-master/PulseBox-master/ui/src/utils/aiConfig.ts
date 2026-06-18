import * as db from './db';

export interface AIConfig {
    baseUrl: string;
    apiKey: string;
    defaultModel: string;
    maxTokens: number;
    temperature: number;
    systemPrompt: string;
    enableStream?: boolean;
}

const AI_CONFIG_KEY = 'ai_config';

// Default configuration
const DEFAULT_CONFIG: AIConfig = {
    baseUrl: '',
    apiKey: '',
    defaultModel: '',
    maxTokens: 2048,
    temperature: 0.7,
    systemPrompt: '浣犳槸涓€涓湁甯姪鐨勫姪鎵嬨€備笉瑕佷娇鐢?emoji銆備笉瑕佷娇鐢?Markdown銆佹爣棰樸€佸垪琛ㄣ€佷唬鐮佸潡銆佸姞绮椼€佸弽寮曞彿绛夋牸寮忋€傚彧杈撳嚭鑷劧鐨勭函鏂囨湰涓枃锛屽垎娈典篃鐢ㄦ櫘閫氭枃鏈€?',
    enableStream: true
};

class AIConfigManager {
    private config: AIConfig | null = null;
    private listeners: ((config: AIConfig) => void)[] = [];

    async load(): Promise<AIConfig> {
        if (this.config) {
            return this.config;
        }
        
        const saved = await db.get<AIConfig>(AI_CONFIG_KEY);
        if (saved) {
            const merged = { ...DEFAULT_CONFIG, ...saved };
            if (!merged.systemPrompt) {
                merged.systemPrompt = DEFAULT_CONFIG.systemPrompt;
            }
            this.config = merged;
        } else {
            this.config = { ...DEFAULT_CONFIG };
        }
        
        return this.config;
    }

    async save(config: Partial<AIConfig>): Promise<boolean> {
        if (!this.config) {
            await this.load();
        }
        
        this.config = { ...this.config!, ...config };
        const success = await db.set(AI_CONFIG_KEY, this.config);
        
        if (success) {
            this._notifyListeners();
        }
        
        return success;
    }

    get(): AIConfig {
        if (!this.config) {
            return { ...DEFAULT_CONFIG };
        }
        return this.config;
    }

    async reset(): Promise<boolean> {
        this.config = { ...DEFAULT_CONFIG };
        return await db.set(AI_CONFIG_KEY, this.config);
    }

    onConfigChange(callback: (config: AIConfig) => void): () => void {
        this.listeners.push(callback);
        return () => {
            const idx = this.listeners.indexOf(callback);
            if (idx !== -1) {
                this.listeners.splice(idx, 1);
            }
        };
    }

    private _notifyListeners() {
        if (this.config) {
            this.listeners.forEach(cb => {
                try {
                    cb(this.config!);
                } catch (e) {
                }
            });
        }
    }
}

export const aiConfig = new AIConfigManager();
