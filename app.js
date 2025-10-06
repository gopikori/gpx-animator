// Global variables
let map;
let routeCoordinates = [];
let routePolyline;
let animatedPolyline;
let currentMarker;
let startMarker;
let endMarker;
let animationIndex = 0;
let isPlaying = false;
let animationSpeed = 10;
let animationInterval;
let totalDistance = 0;
let gpxData = null;

// Initialize the map
function initMap() {
    map = L.map('map').setView([37.5629, -122.5126], 13);

    // Add OpenStreetMap tile layer
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        maxZoom: 19
    }).addTo(map);

    // Load the default GPX file automatically
    loadDefaultGPX();
}

// Load the default GPX file
async function loadDefaultGPX() {
    try {
        const response = await fetch('20251004_114742.gpx');
        const text = await response.text();
        parseGPX(text);
    } catch (error) {
        console.error('Error loading default GPX file:', error);
        document.getElementById('loading').classList.add('hidden');
    }
}

// Parse GPX file
function parseGPX(gpxText) {
    const parser = new DOMParser();
    const gpxDoc = parser.parseFromString(gpxText, 'text/xml');

    // Extract track points
    const trkpts = gpxDoc.getElementsByTagName('trkpt');
    routeCoordinates = [];

    for (let i = 0; i < trkpts.length; i++) {
        const lat = parseFloat(trkpts[i].getAttribute('lat'));
        const lon = parseFloat(trkpts[i].getAttribute('lon'));

        // Get elevation if available
        const eleNode = trkpts[i].getElementsByTagName('ele')[0];
        const elevation = eleNode ? parseFloat(eleNode.textContent) : 0;

        // Get time if available
        const timeNode = trkpts[i].getElementsByTagName('time')[0];
        const time = timeNode ? new Date(timeNode.textContent) : null;

        routeCoordinates.push({
            lat: lat,
            lng: lon,
            elevation: elevation,
            time: time
        });
    }

    if (routeCoordinates.length > 0) {
        displayRoute();
        calculateStats();
        document.getElementById('loading').classList.add('hidden');
        document.getElementById('controls').style.display = 'flex';
        document.getElementById('infoPanel').style.display = 'block';
    }
}

// Display the complete route on map
function displayRoute() {
    // Clear existing route if any
    if (routePolyline) {
        map.removeLayer(routePolyline);
    }
    if (animatedPolyline) {
        map.removeLayer(animatedPolyline);
    }
    if (currentMarker) {
        map.removeLayer(currentMarker);
    }
    if (startMarker) {
        map.removeLayer(startMarker);
    }
    if (endMarker) {
        map.removeLayer(endMarker);
    }

    // Create the full route polyline
    const latlngs = routeCoordinates.map(coord => [coord.lat, coord.lng]);

    // Draw the complete route in gray
    routePolyline = L.polyline(latlngs, {
        color: '#999',
        weight: 4,
        opacity: 0.5
    }).addTo(map);

    // Create animated polyline (initially empty)
    animatedPolyline = L.polyline([], {
        color: '#667eea',
        weight: 5,
        opacity: 0.8
    }).addTo(map);

    // Add start marker
    startMarker = L.marker([routeCoordinates[0].lat, routeCoordinates[0].lng], {
        icon: L.divIcon({
            html: '<div style="background: #4CAF50; color: white; padding: 5px 10px; border-radius: 20px; font-weight: bold; box-shadow: 0 2px 5px rgba(0,0,0,0.3);">START</div>',
            className: 'custom-div-icon',
            iconSize: [60, 30],
            iconAnchor: [30, 15]
        })
    }).addTo(map);

    // Add end marker
    const lastPoint = routeCoordinates[routeCoordinates.length - 1];
    endMarker = L.marker([lastPoint.lat, lastPoint.lng], {
        icon: L.divIcon({
            html: '<div style="background: #f44336; color: white; padding: 5px 10px; border-radius: 20px; font-weight: bold; box-shadow: 0 2px 5px rgba(0,0,0,0.3);">END</div>',
            className: 'custom-div-icon',
            iconSize: [50, 30],
            iconAnchor: [25, 15]
        })
    }).addTo(map);

    // Create current position marker
    currentMarker = L.marker([routeCoordinates[0].lat, routeCoordinates[0].lng], {
        icon: L.divIcon({
            html: '<div style="width: 20px; height: 20px; background: #667eea; border: 3px solid white; border-radius: 50%; box-shadow: 0 2px 5px rgba(0,0,0,0.3);"></div>',
            className: 'custom-div-icon',
            iconSize: [20, 20],
            iconAnchor: [10, 10]
        })
    }).addTo(map);

    // Fit map to route bounds
    map.fitBounds(routePolyline.getBounds(), { padding: [50, 50] });
}

// Calculate route statistics
function calculateStats() {
    totalDistance = 0;
    let totalTime = 0;

    for (let i = 1; i < routeCoordinates.length; i++) {
        const dist = calculateDistance(
            routeCoordinates[i-1].lat,
            routeCoordinates[i-1].lng,
            routeCoordinates[i].lat,
            routeCoordinates[i].lng
        );
        totalDistance += dist;
    }

    // Calculate duration if timestamps are available
    if (routeCoordinates[0].time && routeCoordinates[routeCoordinates.length - 1].time) {
        totalTime = (routeCoordinates[routeCoordinates.length - 1].time - routeCoordinates[0].time) / 1000; // in seconds
    }

    // Update info panel
    document.getElementById('distance').textContent = (totalDistance / 1000).toFixed(2) + ' km';
    document.getElementById('duration').textContent = formatTime(totalTime);
    document.getElementById('points').textContent = routeCoordinates.length;
}

// Calculate distance between two points using Haversine formula
function calculateDistance(lat1, lon1, lat2, lon2) {
    const R = 6371e3; // Earth's radius in meters
    const φ1 = lat1 * Math.PI / 180;
    const φ2 = lat2 * Math.PI / 180;
    const Δφ = (lat2 - lat1) * Math.PI / 180;
    const Δλ = (lon2 - lon1) * Math.PI / 180;

    const a = Math.sin(Δφ/2) * Math.sin(Δφ/2) +
              Math.cos(φ1) * Math.cos(φ2) *
              Math.sin(Δλ/2) * Math.sin(Δλ/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));

    return R * c;
}

// Format time in minutes:seconds
function formatTime(seconds) {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);

    if (hours > 0) {
        return `${hours}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    } else {
        return `${minutes}:${secs.toString().padStart(2, '0')}`;
    }
}

// Start or pause animation
function toggleAnimation() {
    if (isPlaying) {
        pauseAnimation();
    } else {
        startAnimation();
    }
}

// Start animation
function startAnimation() {
    isPlaying = true;
    document.getElementById('playIcon').textContent = '⏸️';
    document.getElementById('playText').textContent = 'Pause';

    animationInterval = setInterval(() => {
        if (animationIndex < routeCoordinates.length) {
            // Update animated polyline
            const currentPath = routeCoordinates.slice(0, animationIndex + 1).map(coord => [coord.lat, coord.lng]);
            animatedPolyline.setLatLngs(currentPath);

            // Update current position marker
            currentMarker.setLatLng([routeCoordinates[animationIndex].lat, routeCoordinates[animationIndex].lng]);

            // Update progress
            const progress = Math.round((animationIndex / (routeCoordinates.length - 1)) * 100);
            document.getElementById('progress').textContent = progress + '%';

            // Pan map to follow marker (optional - can be disabled for better overview)
            if (animationIndex % 10 === 0) { // Update view every 10 points to avoid too much panning
                map.panTo([routeCoordinates[animationIndex].lat, routeCoordinates[animationIndex].lng]);
            }

            animationIndex++;
        } else {
            // Animation complete
            pauseAnimation();
            document.getElementById('progress').textContent = '100%';
        }
    }, 1000 / animationSpeed);
}

// Pause animation
function pauseAnimation() {
    isPlaying = false;
    document.getElementById('playIcon').textContent = '▶️';
    document.getElementById('playText').textContent = 'Play';

    if (animationInterval) {
        clearInterval(animationInterval);
    }
}

// Reset animation
function resetAnimation() {
    pauseAnimation();
    animationIndex = 0;

    // Clear animated polyline
    animatedPolyline.setLatLngs([]);

    // Reset marker position
    currentMarker.setLatLng([routeCoordinates[0].lat, routeCoordinates[0].lng]);

    // Reset progress
    document.getElementById('progress').textContent = '0%';

    // Fit map to route bounds
    map.fitBounds(routePolyline.getBounds(), { padding: [50, 50] });
}

// Handle file upload
function handleFileUpload(event) {
    const file = event.target.files[0];
    if (file && file.name.toLowerCase().endsWith('.gpx')) {
        const reader = new FileReader();
        reader.onload = function(e) {
            parseGPX(e.target.result);
            resetAnimation();
        };
        reader.readAsText(file);
    }
}

// Event listeners
document.addEventListener('DOMContentLoaded', function() {
    initMap();

    // Play/Pause button
    document.getElementById('playBtn').addEventListener('click', toggleAnimation);

    // Reset button
    document.getElementById('resetBtn').addEventListener('click', resetAnimation);

    // Speed slider
    document.getElementById('speedSlider').addEventListener('input', function(e) {
        animationSpeed = parseInt(e.target.value);
        document.getElementById('speedValue').textContent = animationSpeed + 'x';

        // If playing, restart with new speed
        if (isPlaying) {
            pauseAnimation();
            startAnimation();
        }
    });

    // File upload
    document.getElementById('gpxFile').addEventListener('change', handleFileUpload);
});