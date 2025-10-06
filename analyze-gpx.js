// Quick analysis script for GPX data
const fs = require('fs');
const xml2js = require('xml2js');

// Read and parse GPX file
const gpxContent = fs.readFileSync('20251004_114742.gpx', 'utf8');
const parser = new xml2js.Parser();

parser.parseString(gpxContent, (err, result) => {
    if (err) {
        console.error('Error parsing GPX:', err);
        return;
    }

    const trkpts = result.gpx.trk[0].trkseg[0].trkpt;
    console.log(`Total points: ${trkpts.length}`);

    // Calculate distances between consecutive points
    const distances = [];
    let totalDistance = 0;
    let stationaryCount = 0;
    let microMovements = 0;

    for (let i = 1; i < trkpts.length; i++) {
        const lat1 = parseFloat(trkpts[i-1].$.lat);
        const lon1 = parseFloat(trkpts[i-1].$.lon);
        const lat2 = parseFloat(trkpts[i].$.lat);
        const lon2 = parseFloat(trkpts[i].$.lon);

        const dist = calculateDistance(lat1, lon1, lat2, lon2);
        distances.push(dist);
        totalDistance += dist;

        // Count stationary points (less than 1 meter movement)
        if (dist < 1) stationaryCount++;
        // Count micro movements (1-5 meters, likely GPS drift)
        if (dist >= 1 && dist < 5) microMovements++;
    }

    // Calculate statistics
    distances.sort((a, b) => a - b);
    const median = distances[Math.floor(distances.length / 2)];
    const avg = totalDistance / distances.length;
    const max = Math.max(...distances);
    const min = Math.min(...distances);

    console.log('\n=== Distance Analysis (in meters) ===');
    console.log(`Total distance: ${(totalDistance / 1000).toFixed(2)} km`);
    console.log(`Average distance between points: ${avg.toFixed(2)} m`);
    console.log(`Median distance: ${median.toFixed(2)} m`);
    console.log(`Min distance: ${min.toFixed(2)} m`);
    console.log(`Max distance: ${max.toFixed(2)} m`);
    console.log(`\n=== Movement Analysis ===`);
    console.log(`Stationary points (<1m): ${stationaryCount} (${(stationaryCount/distances.length*100).toFixed(1)}%)`);
    console.log(`Micro movements (1-5m): ${microMovements} (${(microMovements/distances.length*100).toFixed(1)}%)`);
    console.log(`Actual movements (>5m): ${distances.filter(d => d > 5).length} (${(distances.filter(d => d > 5).length/distances.length*100).toFixed(1)}%)`);

    // Time analysis
    const time1 = new Date(trkpts[0].time[0]);
    const time2 = new Date(trkpts[trkpts.length-1].time[0]);
    const duration = (time2 - time1) / 1000; // seconds
    console.log(`\n=== Time Analysis ===`);
    console.log(`Recording duration: ${(duration/60).toFixed(1)} minutes`);
    console.log(`Average time between points: ${(duration/trkpts.length).toFixed(1)} seconds`);

    // Clustering recommendation
    console.log(`\n=== Clustering Recommendation ===`);
    const clusterRadius = Math.max(5, median * 3); // Dynamic radius based on median
    console.log(`Suggested cluster radius: ${clusterRadius.toFixed(1)} meters`);
    console.log(`This would merge points within GPS drift range while preserving route detail`);
});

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