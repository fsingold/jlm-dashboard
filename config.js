// Default configuration
const DEFAULT_CONFIG = {
    stopCode: '5851', // Default Jerusalem bus stop code
    refreshInterval: 60, // seconds
    // Cloudflare Worker URL
    workerUrl: 'https://jlm-dashboard.ingold.workers.dev',
    language: 'he' // Hebrew
};

// Load configuration from localStorage or use defaults
function loadConfig() {
    const savedConfig = localStorage.getItem('dashboardConfig');
    if (savedConfig) {
        return { ...DEFAULT_CONFIG, ...JSON.parse(savedConfig) };
    }
    return { ...DEFAULT_CONFIG };
}

// Save configuration to localStorage
function saveConfiguration(config) {
    localStorage.setItem('dashboardConfig', JSON.stringify(config));
}

// Get current configuration
const CONFIG = loadConfig();
