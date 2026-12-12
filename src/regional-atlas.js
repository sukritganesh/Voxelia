import { AIRPORT_MAP, TOWN_MAP, TAHOE_BOUNDS, TAHOE_LANDMARKS } from './tahoe-terrain.js';
import { LUMA_BOUNDS, LUMA_CITY_EDGE } from './luma-coast.js';
import { LUMA_LANDMARKS } from './luma-world.js';

const sheet = (bounds, src, alt) => ({
  src,
  alt,
  minX: bounds.minX,
  minZ: bounds.minZ,
  width: bounds.maxX - bounds.minX,
  height: bounds.maxZ - bounds.minZ,
});
const pins = (sites) => sites.map((site, i) => ({ ...site, symbol: String(i + 1) }));
// Terrain bounds refer to the last playable metre. Map edges enclose the full cells.
const lumaEdges = { ...LUMA_BOUNDS, maxX: LUMA_BOUNDS.maxX + 1, maxZ: LUMA_BOUNDS.maxZ + 1 };

export const REGIONAL_ATLASES = Object.freeze({
  tahoe: {
    mapName: 'relief map',
    title: 'Lake Tahoe relief map',
    caption: 'Lake Tahoe Basin · California / Nevada',
    location: 'California / Nevada',
    layerName: 'Basin relief',
    legend: 'Survey landmarks',
    extent: 'Survey extent',
    scale: 10000,
    bounds: TAHOE_BOUNDS,
    sites: pins(TAHOE_LANDMARKS),
    images: [
      sheet(
        TAHOE_BOUNDS,
        './assets/tahoe/overview.webp',
        'Shaded relief of Lake Tahoe and its lakebed',
      ),
      { ...TOWN_MAP, src: './assets/tahoe/town-surface.webp', className: 'atlas-town' },
      { ...AIRPORT_MAP, src: './assets/tahoe/airport-surface.webp', className: 'atlas-airport' },
    ],
  },
  luma: {
    mapName: 'coastal chart',
    title: 'Porto Luma coastal chart',
    caption: 'Porto Luma · Grand Canal and the outer coast',
    location: 'Porto Luma',
    layerName: 'Coastal chart',
    legend: 'Places to explore',
    extent: 'Mapped coast',
    scale: 2000,
    bounds: lumaEdges,
    sites: pins(LUMA_LANDMARKS),
    images: [
      sheet(
        lumaEdges,
        './assets/luma/coast.webp',
        'Chart of Porto Luma, its outer islands and tropical mainland',
      ),
      {
        minX: -LUMA_CITY_EDGE,
        minZ: -LUMA_CITY_EDGE,
        width: 2 * LUMA_CITY_EDGE,
        height: 2 * LUMA_CITY_EDGE,
        src: './assets/luma/city.webp',
        className: 'atlas-town',
      },
    ],
  },
});
