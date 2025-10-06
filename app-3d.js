// Mapbox GL JS with free token for demo (you should get your own at mapbox.com)
mapboxgl.accessToken = 'pk.eyJ1IjoibWFwYm94IiwiYSI6ImNpejY4NXVycTA2emYycXBndHRqcmZ3N3gifQ.rJcFIG214AriISLbB6B5aw';

// Global variables
let map;
let routeCoordinates = [];
let animationIndex = 0;
let isPlaying = false;
let animationSpeed = 10;
let animationFrame;
let totalDistance = 0;
let currentViewMode = 'streets';
let followMode = false;
let birdViewMode = false;
let fpvMode = false;
let cameraAltitude = 1000;
let routeGeoJSON;
let animatedPoint;
let animatedLine;

// Initialize the map
function initMap() {
    map = new mapboxgl.Map({
        container: 'map',
        style: 'mapbox://styles/mapbox/streets-v12',
        center: [-122.5126, 37.5629],
        zoom: 13,
        pitch: 0,
        bearing: 0,
        antialias: true
    });

    // Add navigation controls
    map.addControl(new mapboxgl.NavigationControl(), 'top-left');

    // Add terrain control for 3D
    map.on('load', () => {
        // Add terrain source
        map.addSource('mapbox-dem', {
            'type': 'raster-dem',
            'url': 'mapbox://mapbox.mapbox-terrain-dem-v1',
            'tileSize': 512,
            'maxzoom': 14
        });

        // Load the default GPX file
        loadDefaultGPX();
    });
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
    }
}

// Display the route on map
function displayRoute() {
    // Create GeoJSON from route coordinates
    routeGeoJSON = {
        'type': 'Feature',
        'properties': {},
        'geometry': {
            'type': 'LineString',
            'coordinates': routeCoordinates.map(coord => [coord.lng, coord.lat, coord.elevation || 0])
        }
    };

    // Add the complete route
    if (map.getSource('route')) {
        map.removeLayer('route');
        map.removeSource('route');
    }

    map.addSource('route', {
        'type': 'geojson',
        'data': routeGeoJSON
    });

    map.addLayer({
        'id': 'route',
        'type': 'line',
        'source': 'route',
        'layout': {
            'line-join': 'round',
            'line-cap': 'round'
        },
        'paint': {
            'line-color': '#888',
            'line-width': 4,
            'line-opacity': 0.6
        }
    });

    // Add animated route layer
    const animatedGeoJSON = {
        'type': 'Feature',
        'properties': {},
        'geometry': {
            'type': 'LineString',
            'coordinates': []
        }
    };

    if (map.getSource('animated-route')) {
        map.removeLayer('animated-route');
        map.removeSource('animated-route');
    }

    map.addSource('animated-route', {
        'type': 'geojson',
        'data': animatedGeoJSON
    });

    map.addLayer({
        'id': 'animated-route',
        'type': 'line',
        'source': 'animated-route',
        'layout': {
            'line-join': 'round',
            'line-cap': 'round'
        },
        'paint': {
            'line-color': '#667eea',
            'line-width': 5,
            'line-opacity': 0.8
        }
    });

    // Add current position marker
    const pointGeoJSON = {
        'type': 'Feature',
        'properties': {},
        'geometry': {
            'type': 'Point',
            'coordinates': [routeCoordinates[0].lng, routeCoordinates[0].lat]
        }
    };

    if (map.getSource('point')) {
        map.removeLayer('point');
        map.removeSource('point');
    }

    map.addSource('point', {
        'type': 'geojson',
        'data': pointGeoJSON
    });

    map.addLayer({
        'id': 'point',
        'source': 'point',
        'type': 'circle',
        'paint': {
            'circle-radius': 10,
            'circle-color': '#667eea',
            'circle-stroke-color': 'white',
            'circle-stroke-width': 3
        }
    });

    // Add start and end markers
    new mapboxgl.Marker({ color: '#4CAF50' })
        .setLngLat([routeCoordinates[0].lng, routeCoordinates[0].lat])
        .setPopup(new mapboxgl.Popup().setText('START'))
        .addTo(map);

    const lastPoint = routeCoordinates[routeCoordinates.length - 1];
    new mapboxgl.Marker({ color: '#f44336' })
        .setLngLat([lastPoint.lng, lastPoint.lat])
        .setPopup(new mapboxgl.Popup().setText('END'))
        .addTo(map);

    // Fit map to route bounds
    const bounds = new mapboxgl.LngLatBounds();
    routeCoordinates.forEach(coord => {
        bounds.extend([coord.lng, coord.lat]);
    });
    map.fitBounds(bounds, { padding: 50 });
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

// Animation functions
function toggleAnimation() {
    if (isPlaying) {
        pauseAnimation();
    } else {
        startAnimation();
    }
}

function startAnimation() {
    isPlaying = true;
    document.getElementById('playIcon').textContent = '⏸️';
    document.getElementById('playText').textContent = 'Pause';
    animate();
}

function pauseAnimation() {
    isPlaying = false;
    document.getElementById('playIcon').textContent = '▶️';
    document.getElementById('playText').textContent = 'Play';
    if (animationFrame) {
        cancelAnimationFrame(animationFrame);
    }
}

function animate() {
    if (!isPlaying || animationIndex >= routeCoordinates.length) {
        if (animationIndex >= routeCoordinates.length) {
            pauseAnimation();
            document.getElementById('progress').textContent = '100%';
        }
        return;
    }

    // Update position based on speed
    const increment = Math.min(animationSpeed, routeCoordinates.length - animationIndex);
    animationIndex = Math.min(animationIndex + increment, routeCoordinates.length - 1);

    const currentPoint = routeCoordinates[animationIndex];

    // Update animated line
    const animatedCoords = routeCoordinates.slice(0, animationIndex + 1).map(coord =>
        [coord.lng, coord.lat, coord.elevation || 0]
    );

    map.getSource('animated-route').setData({
        'type': 'Feature',
        'properties': {},
        'geometry': {
            'type': 'LineString',
            'coordinates': animatedCoords
        }
    });

    // Update current position marker
    map.getSource('point').setData({
        'type': 'Feature',
        'properties': {},
        'geometry': {
            'type': 'Point',
            'coordinates': [currentPoint.lng, currentPoint.lat]
        }
    });

    // Update camera based on mode
    if (followMode || birdViewMode || fpvMode) {
        updateCamera(currentPoint);
    }

    // Update progress and altitude
    const progress = Math.round((animationIndex / (routeCoordinates.length - 1)) * 100);
    document.getElementById('progress').textContent = progress + '%';
    document.getElementById('altitude').textContent = Math.round(currentPoint.elevation || 0) + ' m';

    // Continue animation
    animationFrame = requestAnimationFrame(animate);
}

function updateCamera(point) {
    const bearing = animationIndex < routeCoordinates.length - 1 ?
        getBearing(point, routeCoordinates[animationIndex + 1]) :
        map.getBearing();

    if (fpvMode) {
        // First person view - low and close
        map.easeTo({
            center: [point.lng, point.lat],
            zoom: 18,
            pitch: 75,
            bearing: bearing,
            duration: 100
        });
    } else if (birdViewMode) {
        // Bird's eye view - high altitude following
        map.easeTo({
            center: [point.lng, point.lat],
            zoom: 15,
            pitch: 60,
            bearing: bearing,
            duration: 100
        });
    } else if (followMode) {
        // Normal follow mode
        map.easeTo({
            center: [point.lng, point.lat],
            zoom: 16,
            pitch: 45,
            bearing: bearing,
            duration: 100
        });
    }
}

function getBearing(point1, point2) {
    const lng1 = point1.lng * Math.PI / 180;
    const lng2 = point2.lng * Math.PI / 180;
    const lat1 = point1.lat * Math.PI / 180;
    const lat2 = point2.lat * Math.PI / 180;

    const dLng = lng2 - lng1;

    const x = Math.sin(dLng) * Math.cos(lat2);
    const y = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);

    return Math.atan2(x, y) * 180 / Math.PI;
}

function resetAnimation() {
    pauseAnimation();
    animationIndex = 0;

    // Reset animated line
    map.getSource('animated-route').setData({
        'type': 'Feature',
        'properties': {},
        'geometry': {
            'type': 'LineString',
            'coordinates': []
        }
    });

    // Reset marker position
    if (routeCoordinates.length > 0) {
        map.getSource('point').setData({
            'type': 'Feature',
            'properties': {},
            'geometry': {
                'type': 'Point',
                'coordinates': [routeCoordinates[0].lng, routeCoordinates[0].lat]
            }
        });
    }

    // Reset progress
    document.getElementById('progress').textContent = '0%';
    document.getElementById('altitude').textContent = '0 m';

    // Reset camera
    if (routeCoordinates.length > 0) {
        const bounds = new mapboxgl.LngLatBounds();
        routeCoordinates.forEach(coord => {
            bounds.extend([coord.lng, coord.lat]);
        });
        map.fitBounds(bounds, { padding: 50 });
    }
}

// Map style controls
function setMapStyle(style) {
    // Update button states
    document.querySelectorAll('.view-btn').forEach(btn => btn.classList.remove('active'));

    switch(style) {
        case 'streets':
            map.setStyle('mapbox://styles/mapbox/streets-v12');
            document.getElementById('streetView').classList.add('active');
            map.setTerrain(null);
            break;
        case 'satellite':
            map.setStyle('mapbox://styles/mapbox/satellite-streets-v12');
            document.getElementById('satelliteView').classList.add('active');
            map.setTerrain(null);
            break;
        case 'satellite-3d':
            map.setStyle('mapbox://styles/mapbox/satellite-streets-v12');
            document.getElementById('satellite3DView').classList.add('active');
            // Enable 3D terrain
            setTimeout(() => {
                map.setTerrain({ 'source': 'mapbox-dem', 'exaggeration': 1.5 });
                // Add sky layer for better 3D effect
                if (!map.getLayer('sky')) {
                    map.addLayer({
                        'id': 'sky',
                        'type': 'sky',
                        'paint': {
                            'sky-type': 'atmosphere',
                            'sky-atmosphere-sun': [0.0, 90.0],
                            'sky-atmosphere-sun-intensity': 15
                        }
                    });
                }
            }, 1000);
            break;
        case 'terrain':
            map.setStyle('mapbox://styles/mapbox/outdoors-v12');
            document.getElementById('terrainView').classList.add('active');
            setTimeout(() => {
                map.setTerrain({ 'source': 'mapbox-dem', 'exaggeration': 1.5 });
            }, 1000);
            break;
    }

    currentViewMode = style;

    // Re-add route after style change
    setTimeout(() => {
        if (routeCoordinates.length > 0) {
            displayRoute();
        }
    }, 1000);
}

// Camera controls
function toggleFollowMode() {
    followMode = !followMode;
    birdViewMode = false;
    fpvMode = false;
    updateCameraButtons();
}

function toggleBirdView() {
    birdViewMode = !birdViewMode;
    followMode = false;
    fpvMode = false;
    updateCameraButtons();
}

function toggleFPV() {
    fpvMode = !fpvMode;
    followMode = false;
    birdViewMode = false;
    updateCameraButtons();
}

function updateCameraButtons() {
    document.getElementById('followBtn').classList.toggle('active', followMode);
    document.getElementById('birdViewBtn').classList.toggle('active', birdViewMode);
    document.getElementById('fpvBtn').classList.toggle('active', fpvMode);

    // Reset view if all modes are off
    if (!followMode && !birdViewMode && !fpvMode && routeCoordinates.length > 0) {
        const bounds = new mapboxgl.LngLatBounds();
        routeCoordinates.forEach(coord => {
            bounds.extend([coord.lng, coord.lat]);
        });
        map.fitBounds(bounds, { padding: 50 });
    }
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

    // Speed slider
    document.getElementById('speedSlider').addEventListener('input', function(e) {
        animationSpeed = parseInt(e.target.value);
        document.getElementById('speedValue').textContent = animationSpeed + 'x';
    });

    // Altitude slider
    document.getElementById('altitudeSlider').addEventListener('input', function(e) {
        cameraAltitude = parseInt(e.target.value);
    });

    // File upload
    document.getElementById('gpxFile').addEventListener('change', handleFileUpload);
});