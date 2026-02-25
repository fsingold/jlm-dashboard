// Global state
let refreshTimer = null;
let wakeLock = null;

// Initialize the dashboard when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    initializeDashboard();
    updateDateTime();
    setInterval(updateDateTime, 1000);

    // Request wake lock to keep screen on
    requestWakeLock();
});

// Initialize dashboard
function initializeDashboard() {
    updateStatus('מאתחל...', false);

    // Initial data fetch
    fetchAllData();

    // Set up periodic refresh
    if (refreshTimer) {
        clearInterval(refreshTimer);
    }

    const intervalMs = CONFIG.refreshInterval * 1000;
    refreshTimer = setInterval(fetchAllData, intervalMs);

    updateStatus('מחובר', true);
}

// Update current date and time
function updateDateTime() {
    const now = new Date();

    const timeString = now.toLocaleTimeString('he-IL', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
    });

    const dateString = now.toLocaleDateString('he-IL', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric'
    });

    document.getElementById('currentTime').textContent = timeString;
    document.getElementById('currentDate').textContent = dateString;
}

// Get weather icon based on weather condition
function getWeatherIcon(weatherMain, weatherDescription) {
    const main = weatherMain.toLowerCase();
    const desc = weatherDescription.toLowerCase();

    const hour = new Date().getHours();
    const isNight = hour < 6 || hour > 20;

    if (main.includes('clear')) {
        return isNight ? '🌙' : '☀️';
    } else if (main.includes('cloud')) {
        if (desc.includes('few') || desc.includes('מעט')) {
            return isNight ? '🌙' : '🌤️';
        } else if (desc.includes('scattered') || desc.includes('פזור')) {
            return '⛅';
        } else {
            return '☁️';
        }
    } else if (main.includes('rain')) {
        if (desc.includes('light') || desc.includes('קל')) {
            return '🌦️';
        } else if (desc.includes('heavy') || desc.includes('כבד')) {
            return '🌧️';
        } else {
            return '🌧️';
        }
    } else if (main.includes('drizzle')) {
        return '🌦️';
    } else if (main.includes('thunder') || main.includes('storm')) {
        return '⛈️';
    } else if (main.includes('snow')) {
        return '❄️';
    } else if (main.includes('mist') || main.includes('fog') || main.includes('haze')) {
        return '🌫️';
    } else if (main.includes('dust') || main.includes('sand')) {
        return '🌪️';
    } else {
        return '🌡️';
    }
}

// Fetch all data (bus arrivals and weather)
async function fetchAllData() {
    await Promise.all([
        fetchBusArrivals(),
        fetchWeather()
    ]);

    updateLastUpdateTime();
}

// Fetch bus arrival data via Cloudflare Worker
async function fetchBusArrivals() {
    const busArrivalsContainer = document.getElementById('busArrivals');
    const stationNameElement = document.getElementById('stationName');
    const stationCodeElement = document.getElementById('stationCode');

    try {
        console.log('Fetching bus arrivals for stop:', CONFIG.stopCode);

        const url = CONFIG.workerUrl + '/bus/' + CONFIG.stopCode;
        console.log('Requesting:', url);

        const response = await fetch(url, {
            headers: { 'Accept': 'application/json' },
            cache: 'no-cache'
        });

        console.log('Response status:', response.status);

        if (!response.ok) {
            throw new Error('HTTP ' + response.status + ': ' + response.statusText);
        }

        const contentType = response.headers.get('content-type');
        if (contentType && contentType.includes('text/html')) {
            throw new Error('Worker returned HTML — check the Worker URL in config.js');
        }

        const text = await response.text();
        console.log('Response text (first 200 chars):', text.substring(0, 200));

        let data;
        try {
            data = JSON.parse(text);
        } catch (parseError) {
            console.error('JSON parse error:', parseError);
            throw new Error('Invalid JSON response from API');
        }

        console.log('Bus data received:', data);

        // Update station info
        if (data.stop_info && data.stop_info.name) {
            stationNameElement.textContent = data.stop_info.name.HE || data.stop_info.name.EN || 'תחנה';
            stationCodeElement.textContent = `(${CONFIG.stopCode})`;
        } else {
            stationNameElement.textContent = `תחנה ${CONFIG.stopCode}`;
            stationCodeElement.textContent = '';
        }

        // Display bus arrivals — data.visits is an object keyed by stop code
        let stopVisits = null;

        if (data.visits) {
            stopVisits = data.visits[CONFIG.stopCode] || data.visits[CONFIG.stopCode.toString()];
            if (!stopVisits && Array.isArray(data.visits)) {
                stopVisits = data.visits;
            }
        }

        if (stopVisits && Array.isArray(stopVisits) && stopVisits.length > 0) {
            displayBusArrivals(stopVisits);
        } else {
            busArrivalsContainer.innerHTML = '<div class="no-data">אין אוטובוסים בתחנה כרגע<br><small>או שאין שירות בשעה זו</small></div>';
        }

    } catch (error) {
        console.error('Error fetching bus arrivals:', error);
        let errorMsg = error.message;

        if (error.message.includes('Failed to fetch') || error.name === 'TypeError') {
            errorMsg = 'בעיית חיבור — בדוק את ה-Worker URL בהגדרות';
        }

        busArrivalsContainer.innerHTML = '<div class="error">שגיאה בטעינת מידע על אוטובוסים<br>' + errorMsg + '<br><small>קוד תחנה: ' + CONFIG.stopCode + '</small></div>';
        updateStatus('שגיאה בחיבור', false);
    }
}

// Display bus arrivals in the UI
function displayBusArrivals(visits) {
    const busArrivalsContainer = document.getElementById('busArrivals');

    if (!visits || !Array.isArray(visits) || visits.length === 0) {
        busArrivalsContainer.innerHTML = '<div class="no-data">אין אוטובוסים בתחנה כרגע</div>';
        return;
    }

    // Remove duplicates
    const seenTrips = new Set();
    const uniqueVisits = visits.filter(visit => {
        let tripId = null;
        try {
            if (visit.static_info && visit.static_info.trip_id) {
                tripId = visit.static_info.trip_id;
            }
        } catch (e) {}

        const key = tripId ? tripId : visit.line_name + '_' + visit.eta;
        if (seenTrips.has(key)) return false;
        seenTrips.add(key);
        return true;
    });

    // Sort by ETA
    uniqueVisits.sort((a, b) => {
        const etaA = a.eta ? new Date(a.eta).getTime() : Infinity;
        const etaB = b.eta ? new Date(b.eta).getTime() : Infinity;
        return etaA - etaB;
    });

    const busItemsHTML = uniqueVisits.map(visit => {
        const lineNumber = visit.line_name || '?';

        let destination = 'לא ידוע';
        try {
            if (visit.static_info && visit.static_info.route && visit.static_info.route.destination) {
                destination = visit.static_info.route.destination.name.HE ||
                              visit.static_info.route.destination.name.EN ||
                              'לא ידוע';
            }
        } catch (e) {}

        let etaMinutes = null;
        if (visit.eta) {
            try {
                etaMinutes = Math.round((new Date(visit.eta) - new Date()) / 1000 / 60);
            } catch (e) {}
        }

        let etaDisplay = '';
        let etaClass = '';

        if (etaMinutes !== null) {
            if (etaMinutes <= 0) {
                etaDisplay = 'מגיע';
                etaClass = 'arriving';
            } else if (etaMinutes === 1) {
                etaDisplay = 'דקה';
                etaClass = 'soon';
            } else if (etaMinutes < 5) {
                etaDisplay = `${etaMinutes} דק'`;
                etaClass = 'soon';
            } else {
                etaDisplay = `${etaMinutes} דק'`;
            }
        } else {
            etaDisplay = '?';
        }

        let arrivalTimeDisplay = '';
        if (visit.eta) {
            arrivalTimeDisplay = new Date(visit.eta).toLocaleTimeString('he-IL', {
                hour: '2-digit',
                minute: '2-digit'
            });
        }

        return `
            <div class="bus-item">
                <div class="bus-info">
                    <div class="bus-line">${lineNumber}</div>
                    <div class="bus-destination">${destination}</div>
                </div>
                <div class="bus-time">
                    <div class="eta ${etaClass}">${etaDisplay}</div>
                    ${arrivalTimeDisplay ? `<div class="arrival-time">${arrivalTimeDisplay}</div>` : ''}
                </div>
            </div>
        `;
    }).join('');

    busArrivalsContainer.innerHTML = busItemsHTML;
}

// Fetch weather data via Cloudflare Worker
async function fetchWeather() {
    const temperatureElement = document.getElementById('temperature');
    const descriptionElement = document.getElementById('weatherDescription');
    const humidityElement = document.getElementById('humidity');
    const windSpeedElement = document.getElementById('windSpeed');
    const weatherUpdateTimeElement = document.getElementById('weatherUpdateTime');

    try {
        console.log('Fetching weather data via Worker...');

        const response = await fetch(CONFIG.workerUrl + '/weather', { mode: 'cors' });

        console.log('Weather response status:', response.status);

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }

        const data = await response.json();
        console.log('Weather data received:', data);

        const temperature = Math.round(data.main.temp);
        const description = data.weather[0].description;
        const weatherMain = data.weather[0].main;
        const humidity = data.main.humidity;
        const windSpeed = Math.round(data.wind.speed * 3.6);

        document.getElementById('weatherIcon').textContent = getWeatherIcon(weatherMain, description);
        temperatureElement.textContent = `${temperature}°C`;
        descriptionElement.textContent = description;
        humidityElement.textContent = `${humidity}%`;
        windSpeedElement.textContent = `${windSpeed} km/h`;

        const now = new Date();
        weatherUpdateTimeElement.textContent = now.toLocaleTimeString('he-IL', {
            hour: '2-digit',
            minute: '2-digit'
        });

        console.log('Weather updated successfully');
        fetchWeatherForecast();

    } catch (error) {
        console.error('Error fetching weather:', error);

        let errorMsg = error.message;
        if (error.message.includes('Failed to fetch') || error.name === 'TypeError') {
            errorMsg = 'בעיית חיבור — בדוק את ה-Worker URL';
        }

        temperatureElement.textContent = '--°C';
        descriptionElement.textContent = `שגיאה: ${errorMsg}`;
        updateStatus('שגיאה במזג אוויר', false);
    }
}

// Fetch weather forecast via Cloudflare Worker
async function fetchWeatherForecast() {
    const forecastContainer = document.getElementById('forecastContainer');
    const rainAlert = document.getElementById('rainAlert');

    try {
        console.log('Fetching forecast via Worker...');

        const response = await fetch(CONFIG.workerUrl + '/forecast', { mode: 'cors' });

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }

        const data = await response.json();

        const now = new Date();
        const twelveHoursLater = new Date(now.getTime() + 12 * 60 * 60 * 1000);

        const next12Hours = data.list.filter(item => {
            const itemTime = new Date(item.dt * 1000);
            return itemTime >= now && itemTime <= twelveHoursLater;
        }).slice(0, 4);

        let rainExpected = false;
        let rainTimes = [];

        const forecastHTML = next12Hours.map(item => {
            const time = new Date(item.dt * 1000);
            const timeStr = time.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
            const temp = Math.round(item.main.temp);
            const description = item.weather[0].description;
            const weatherMain = item.weather[0].main.toLowerCase();
            const hasRain = weatherMain.includes('rain') || item.rain?.['3h'] > 0 || description.includes('גשם');

            if (hasRain) {
                rainExpected = true;
                rainTimes.push(timeStr);
            }

            const rainAmount = item.rain?.['3h'] || 0;
            const forecastIcon = getWeatherIcon(weatherMain, description);

            return `
                <div class="forecast-item">
                    <div class="forecast-time">${timeStr}</div>
                    <div class="forecast-icon">${forecastIcon}</div>
                    <div class="forecast-temp">${temp}°C</div>
                    <div class="forecast-desc">${description}</div>
                    ${hasRain ? `<div class="forecast-rain has-rain">💧 ${rainAmount > 0 ? rainAmount.toFixed(1) + ' מ"מ' : 'גשם'}</div>` : ''}
                </div>
            `;
        }).join('');

        forecastContainer.innerHTML = forecastHTML || '<div class="no-data">אין נתוני תחזית</div>';

        if (rainExpected) {
            rainAlert.className = 'rain-alert show';
            rainAlert.textContent = `⚠️ צפוי גשם בשעות: ${rainTimes.join(', ')}`;
        } else {
            rainAlert.className = 'rain-alert';
            rainAlert.textContent = '';
        }

    } catch (error) {
        console.error('Error fetching forecast:', error);
        forecastContainer.innerHTML = '<div class="error">שגיאה בטעינת תחזית</div>';
    }
}

// Update status message
function updateStatus(message, isOnline) {
    const statusElement = document.getElementById('statusMessage');
    statusElement.textContent = message;

    if (isOnline) {
        statusElement.classList.add('online');
        statusElement.classList.remove('offline');
    } else {
        statusElement.classList.add('offline');
        statusElement.classList.remove('online');
    }
}

// Update last update time
function updateLastUpdateTime() {
    const lastUpdateElement = document.getElementById('lastUpdate');
    const now = new Date();
    lastUpdateElement.textContent = `עדכון אחרון: ${now.toLocaleTimeString('he-IL', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
    })}`;
}

// Request wake lock to keep screen on
async function requestWakeLock() {
    try {
        if ('wakeLock' in navigator) {
            wakeLock = await navigator.wakeLock.request('screen');
            console.log('Wake Lock activated');

            wakeLock.addEventListener('release', () => {
                console.log('Wake Lock released');
            });

            document.addEventListener('visibilitychange', async () => {
                if (document.visibilityState === 'visible' && wakeLock !== null) {
                    wakeLock = await navigator.wakeLock.request('screen');
                }
            });
        }
    } catch (err) {
        console.error('Wake Lock error:', err);
    }
}

// Configuration Modal Functions
function openConfigModal() {
    document.getElementById('configModal').classList.remove('hidden');
    document.getElementById('stopCodeInput').value = CONFIG.stopCode;
    document.getElementById('refreshIntervalInput').value = CONFIG.refreshInterval;
    document.getElementById('workerUrlInput').value = CONFIG.workerUrl || '';
}

function closeConfigModal() {
    document.getElementById('configModal').classList.add('hidden');
}

function saveConfig() {
    const stopCode = document.getElementById('stopCodeInput').value.trim();
    const refreshInterval = parseInt(document.getElementById('refreshIntervalInput').value);
    const workerUrl = document.getElementById('workerUrlInput').value.trim();

    if (stopCode) CONFIG.stopCode = stopCode;
    if (refreshInterval && refreshInterval >= 10) CONFIG.refreshInterval = refreshInterval;
    if (workerUrl) CONFIG.workerUrl = workerUrl;

    saveConfiguration(CONFIG);
    closeConfigModal();
    initializeDashboard();
}

// Handle online/offline events
window.addEventListener('online', () => {
    updateStatus('מחובר', true);
    fetchAllData();
});

window.addEventListener('offline', () => {
    updateStatus('אין חיבור לאינטרנט', false);
});

// Refresh data when app becomes visible again
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
        fetchAllData();
    }
});

// Expose config functions globally for HTML onclick handlers
window.openConfigModal = openConfigModal;
window.closeConfigModal = closeConfigModal;
window.saveConfig = saveConfig;
