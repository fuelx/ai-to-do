const { normalizeProvider } = require('./config');

class AiRouter {
  constructor({ config, ollamaClient, geminiClient }) {
    this.defaultProvider = normalizeProvider(config.aiProvider);
    this.ollama = ollamaClient;
    this.gemini = geminiClient;
  }

  resolveProvider(requestedProvider) {
    const mode = requestedProvider ? normalizeProvider(requestedProvider) : this.defaultProvider;
    if (mode === 'gemini') return 'gemini';
    if (mode === 'ollama') return 'ollama';
    return this.gemini.isConfigured() ? 'gemini' : 'ollama';
  }

  async checkHealth(requestedProvider) {
    const [geminiStatus, ollamaStatus] = await Promise.all([
      this.gemini.checkHealth(),
      this.ollama.checkHealth()
    ]);

    const activeProvider = this.resolveProvider(requestedProvider);
    return {
      activeProvider,
      defaultProvider: this.defaultProvider,
      gemini: geminiStatus,
      ollama: ollamaStatus
    };
  }

  async generateStrictJson({ system, prompt, schema, provider }) {
    const selected = this.resolveProvider(provider);
    if (selected === 'gemini') {
      const data = await this.gemini.generateStrictJson({ system, prompt });
      return { data, provider: 'gemini', model: this.gemini.model };
    }
    const data = await this.ollama.generateStrictJson({ system, prompt, schema });
    return { data, provider: 'ollama', model: this.ollama.model };
  }
}

module.exports = { AiRouter };
