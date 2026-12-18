import { lazy, Suspense, useState } from 'react';
import { layers, type LayerId } from '../lib/layers';
import type { CountryView } from '../lib/model';
import type { Country, HistoricalFile } from '../lib/types';
import { MapLegend } from './MapLegend';
import { CountryDetail } from './CountryDetail';
import { CountrySelect, Segmented } from './Controls';

// The map library and boundaries load after the headline is on screen.
const AfricaMap = lazy(() => import('./AfricaMap'));

interface Props {
  views: CountryView[];
  countries: Country[];
  historical: HistoricalFile | null;
  selected: string | null;
  moveFocus: boolean;
  onSelect: (iso3: string | null) => void;
  onShowHistory: (iso3: string) => void;
}

export function MapSection(props: Props) {
  const [layerId, setLayerId] = useState<LayerId>('deficit');
  const layer = layers.find((l) => l.id === layerId)!;
  return (
    <section id="map" className="section wrap" aria-labelledby="map-title">
      <div className="section-head">
        <h2 id="map-title">Where the deficit is</h2>
      </div>
      <div className="map-tools">
        <Segmented label="Map layer" options={layers.map((l) => ({ value: l.id, label: l.name }))} value={layerId} onChange={setLayerId} />
        <CountrySelect label="Country" countries={props.countries} value={props.selected} onChange={props.onSelect} />
      </div>
      <div className="map-grid">
        <div className="map-column">
          <MapLegend layer={layer} views={props.views} />
          <Suspense fallback={<div className="map map-loading" aria-busy="true" />}>
            <AfricaMap views={props.views} layer={layer} selected={props.selected} onSelect={props.onSelect} />
          </Suspense>
          <p className="note">Circles mark island states. Equal-area projection. Boundaries: Natural Earth.</p>
        </div>
        <div id="country" className="panel-column">
          <CountryDetail {...props} />
        </div>
      </div>
    </section>
  );
}
