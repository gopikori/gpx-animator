# GPX Route Animator

A web-based application for visualizing and animating GPX (GPS Exchange Format) files on interactive maps with multiple viewing modes and animation controls.

## Features

- **Interactive Map Visualization**: Display GPX routes on various map layers (street, satellite, topographic, cycling)
- **Smart Animation**: Two animation modes with automatic speed calculation
  - **Smooth Mode**: Removes GPS drift for fluid playback
  - **Realistic Mode**: Shows actual time spent at each location
- **Dynamic Speed Control**: Automatically adjusts animation speed for ~30 second playback
- **Multiple Map Styles**:
  - OpenStreetMap (Street View)
  - ESRI Satellite Imagery
  - USGS Topographic Maps
  - CyclOSM Cycling Maps
- **Route Statistics**: Distance, duration, elevation, and progress tracking
- **Responsive Controls**: Play/pause, reset, follow mode, and adjustable speed (1x-1000x)

## Demo

The app loads with a sample GPX file (`sample.gpx`) demonstrating a ~10km route with 13,774 GPS points.

## Prerequisites

- A modern web browser (Chrome, Firefox, Safari, Edge)
- Python 3.x (for local development server) OR any HTTP server

## Installation & Setup

### Option 1: Quick Start with Python

1. Clone or download this repository:
```bash
git clone <repository-url>
cd gpx
```

2. Start the Python HTTP server:
```bash
python3 -m http.server 8000
```

3. Open your browser and navigate to:
```
http://localhost:8000
```

### Option 2: Using Node.js

1. Install `http-server` globally:
```bash
npm install -g http-server
```

2. Navigate to the project directory and start the server:
```bash
cd gpx
http-server -p 8000
```

3. Open your browser and navigate to:
```
http://localhost:8000
```

### Option 3: Using Docker

1. Create a `Dockerfile`:
```dockerfile
FROM nginx:alpine
COPY . /usr/share/nginx/html
EXPOSE 80
```

2. Build and run:
```bash
docker build -t gpx-animator .
docker run -p 8000:80 gpx-animator
```

3. Open your browser and navigate to:
```
http://localhost:8000
```

## Usage

### Basic Controls

- **Play/Pause**: Start or pause the route animation
- **Reset**: Return to the beginning of the route
- **Follow**: Camera follows the GPS point during animation
- **Speed Slider**: Adjust animation speed from 1x to 1000x

### Animation Modes

- **Smooth Mode** (Default): Intelligently clusters GPS points to remove drift and create fluid animation
- **Realistic Mode**: Shows exact GPS data including pauses and time spent at locations

### Loading GPX Files

1. Click the "📁 Choose GPX File" button in the bottom-right corner
2. Select a GPX file from your computer
3. The route will automatically load and calculate optimal animation speed

### Map Views

Switch between different map styles using the buttons in the top-right:
- 🗺️ Street Map (OpenStreetMap)
- 🛰️ Satellite (ESRI Imagery)
- ⛰️ Topographic (USGS National Map)
- 🚴 Cycling Map (CyclOSM)

## Deployment

### Deploy to GitHub Pages

1. Create a new repository on GitHub
2. Push the files to the repository:
```bash
git init
git add .
git commit -m "Initial commit"
git remote add origin <your-repo-url>
git push -u origin main
```

3. Go to Settings → Pages in your GitHub repository
4. Select "Deploy from a branch" and choose "main" branch
5. Your app will be available at: `https://<username>.github.io/<repository-name>/`

### Deploy to Netlify

1. Zip the project files
2. Go to [Netlify Drop](https://app.netlify.com/drop)
3. Drag and drop the zip file
4. Your app will be instantly deployed with a unique URL

### Deploy to Vercel

1. Install Vercel CLI:
```bash
npm i -g vercel
```

2. Deploy:
```bash
vercel
```

3. Follow the prompts to deploy your app

### Deploy to Any Static Host

Since this is a purely client-side application, you can host it on any static file server:
- AWS S3 + CloudFront
- Google Cloud Storage
- Azure Blob Storage
- Any web hosting service

Simply upload the following files:
- `index.html`
- `sample.gpx`
- Any additional GPX files you want to include

## File Structure

```
gpx/
├── index.html      # Main application file
├── sample.gpx      # Sample GPX file (loaded by default)
└── README.md       # This file
```

## Technical Details

### GPX Processing

The application processes GPX files with:
- **Smart Clustering**: Groups GPS points within 5-meter radius to handle GPS drift
- **Catmull-Rom Spline Interpolation**: Creates smooth curves between points
- **Dynamic Speed Calculation**: Adjusts playback speed based on route length

### Browser Compatibility

- Chrome 90+
- Firefox 88+
- Safari 14+
- Edge 90+

### Dependencies

The app uses CDN-hosted libraries (no installation required):
- **Leaflet.js 1.9.4**: Interactive map library
- **OpenStreetMap**: Map tiles (no API key required)
- **ESRI ArcGIS**: Satellite imagery (no API key required)

## Customization

### Changing Default GPX File

1. Replace `sample.gpx` with your GPX file
2. Update line 429 in `index.html`:
```javascript
const response = await fetch('your-file.gpx');
```

### Adjusting Animation Duration

To change the target animation duration (default 30 seconds), modify line 725 in `index.html`:
```javascript
const targetDuration = 30; // Change to desired seconds
```

### Adding Map Layers

Add new tile layers in the `tileLayers` object (starting at line 375):
```javascript
newLayer: L.tileLayer('https://your-tile-server/{z}/{x}/{y}.png', {
    attribution: 'Your Attribution',
    maxZoom: 19
})
```

## Troubleshooting

### GPX File Not Loading
- Ensure the GPX file is valid XML format
- Check browser console for errors (F12)
- Verify file size is under 50MB

### Map Not Displaying
- Check internet connection (requires tile server access)
- Try refreshing the page
- Clear browser cache

### Animation Issues
- Ensure GPX file contains valid trackpoints
- Check that coordinates are in decimal degrees
- Verify timestamps are present for realistic mode

## License

This project is open source and available under the MIT License.

## Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

## Support

For issues or questions, please open an issue on GitHub or contact the maintainers.

---

Built with ❤️ using Leaflet.js and OpenStreetMap