import { NO_DATA, type Layer } from '../lib/layers';
import type { CountryView } from '../lib/model';

export function MapLegend({ layer, views }: { layer: Layer; views: CountryView[] }) {
  const missing = views.filter((v) => v.rank === null);
  return (
    <div className="map-legend">
      <h3>{layer.legendTitle}</h3>
      <ul>
        {layer.bins.map((bin) => (
          <li key={bin.label}><i style={{ background: bin.color }} />{bin.label}</li>
        ))}
        {missing.length > 0 && <li><i style={{ background: NO_DATA }} />No data: {missing.map((v) => v.country.name).join(', ')}</li>}
        <li><i className="hatch" />Western Sahara, no separate data</li>
      </ul>
    </div>
  );
}
