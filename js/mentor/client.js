import { JARVIS_SYSTEM_PROMPT } from './prompts.js';

export class JarvisMentorClient {
  constructor() {
    this.storageKey = 'jarvis-mentor-config-v1';
    this.config = this.loadConfig();
  }

  loadConfig() {
    try {
      const saved = JSON.parse(localStorage.getItem(this.storageKey));
      if (saved) return saved;
    } catch (e) {}
    return {
      provider: 'groq', // 'groq', 'ollama', 'custom'
      endpoint: 'https://api.groq.com/openai/v1/chat/completions',
      apiKey: '',
      model: 'llama-3.3-70b-versatile'
    };
  }

  saveConfig(cfg) {
    this.config = { ...this.config, ...cfg };
    localStorage.setItem(this.storageKey, JSON.stringify(this.config));
  }

  async generateSkillBranch(goalText, onProgress) {
    onProgress?.('Джарвис анализирует цель и проектирует дерево...');

    let url = this.config.endpoint;
    let headers = { 'Content-Type': 'application/json' };
    
    if (this.config.provider === 'ollama') {
      if (!url) url = 'http://localhost:11434/v1/chat/completions';
    } else {
      if (!this.config.apiKey) {
        throw new Error('Укажите API-ключ в настройках Наставника (Groq, Gemini или OpenRouter)');
      }
      headers['Authorization'] = `Bearer ${this.config.apiKey.trim()}`;
    }

    const payload = {
      model: this.config.model || 'llama-3.3-70b-versatile',
      messages: [
        { role: 'system', content: JARVIS_SYSTEM_PROMPT },
        { role: 'user', content: `Спроектируй RPG-ветку прокачки для цели: "${goalText}". Разложи на 4-6 последовательных нод.` }
      ],
      temperature: 0.7,
      response_format: { type: "json_object" }
    };

    let res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload)
    });

    // Fallback for free OpenRouter / local Ollama models that reject response_format
    if (!res.ok && res.status === 400) {
      const errTxt = await res.text();
      if (/response_format|json_object|unsupported/i.test(errTxt)) {
        const retryPayload = { ...payload };
        delete retryPayload.response_format;
        res = await fetch(url, {
          method: 'POST',
          headers,
          body: JSON.stringify(retryPayload)
        });
      } else {
        throw new Error(`Ошибка ответа ИИ (${res.status}): ${errTxt.slice(0, 200)}`);
      }
    }

    if (!res.ok) {
      const errTxt = await res.text();
      throw new Error(`Ошибка ответа ИИ (${res.status}): ${errTxt.slice(0, 200)}`);
    }

    const json = await res.json();
    const content = json.choices?.[0]?.message?.content;
    if (!content) throw new Error('Пустой ответ от модели');

    let parsed;
    try {
      parsed = JSON.parse(content);
    } catch (e) {
      const m = content.match(/\{[\s\S]*\}/);
      if (m) parsed = JSON.parse(m[0]);
      else throw new Error('Не удалось разобрать JSON-структуру дерева от ИИ');
    }

    if (!parsed.category || !Array.isArray(parsed.tasks)) {
      throw new Error('Некорректная структура ответа: отсутствует category или tasks');
    }

    return parsed;
  }
}
