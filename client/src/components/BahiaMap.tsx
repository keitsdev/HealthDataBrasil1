import { useMemo, useRef, useState } from "react";
import { GitCompareArrows, Minus, Plus, RotateCcw, Table2 } from "lucide-react";
import { BAHIA_GEO } from "@/lib/bahiaGeo";
import { DISEASES, DiseaseKey, MunicipalityDatum, attentionLabel, metricValue, unitFor } from "@/lib/healthData";

type Props = {
  cities: MunicipalityDatum[]; visible: Set<string>; selected: string; compare: string[];
  disease: DiseaseKey; measure: string; region: string; onSelect: (n: string) => void; onToggleCompare: (n: string) => void;
};
const fmt = (n: number) => new Intl.NumberFormat("pt-BR").format(n);
// deslocamento dos rótulos (evita sobreposição no litoral): [lado, linha]
const OFF: Record<string, [number, number]> = { "Feira de Santana": [-1, 0], Alagoinhas: [1, -1], Camaçari: [1, -1], Salvador: [1, 0.6], Itabuna: [1, 1.1], "Ilhéus": [1, -0.5], "Porto Seguro": [1, 0.4] };
const VB = BAHIA_GEO.viewBox.split(" ").map(Number);

function Marker({ shape, x, y, r, fill }: { shape: string; x: number; y: number; r: number; fill: string }) {
  const p = { fill, stroke: "#12292C", strokeWidth: 2.5 };
  if (shape === "triangle") return <path d={`M${x} ${y - r}L${x + r} ${y + r * 0.8}L${x - r} ${y + r * 0.8}Z`} {...p} />;
  if (shape === "square") return <rect x={x - r * 0.85} y={y - r * 0.85} width={r * 1.7} height={r * 1.7} {...p} />;
  return <circle cx={x} cy={y} r={r} {...p} />;
}

export function BahiaMap({ cities, visible, selected, compare, disease, measure, region, onSelect, onToggleCompare }: Props) {
  const [zoom, setZoom] = useState(1); const [pan, setPan] = useState({ x: 0, y: 0 });
  const [hover, setHover] = useState<string | null>(null); const [compareMode, setCompareMode] = useState(false); const [asTable, setAsTable] = useState(false);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const meta = DISEASES.find((d) => d.key === disease); const ramp = meta?.ramp ?? ["#E8F0F0", "#B5D3D6", "#74AEB4", "#357F87", "#14494F"];
  const shape = meta?.shape ?? "circle";
  const values = useMemo(() => Object.fromEntries(cities.map((c) => [c.name, metricValue(c, disease, measure, cities)])), [cities, disease, measure]);
  const max = Math.max(...Object.values(values), 1);
  const step = (v: number) => Math.min(4, Math.floor((v / max) * 5));
  const vw = VB[2] / zoom, vh = VB[3] / zoom;
  const vx = Math.min(Math.max(pan.x + (VB[2] - vw) / 2, 0), VB[2] - vw), vy = Math.min(Math.max(pan.y + (VB[3] - vh) / 2, 0), VB[3] - vh);
  const click = (n: string) => (compareMode ? onToggleCompare(n) : onSelect(n));
  const hv = cities.find((c) => c.name === (hover ?? selected));
  const unit = unitFor(disease);

  return <div className="bmap">
    <div className="bmap-bar" role="toolbar" aria-label="Controles do mapa">
      <button className="bmap-btn" onClick={() => setZoom((z) => Math.min(z * 1.5, 5))} aria-label="Aproximar"><Plus size={16} /></button>
      <button className="bmap-btn" onClick={() => setZoom((z) => Math.max(z / 1.5, 1))} aria-label="Afastar"><Minus size={16} /></button>
      <button className="bmap-btn" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }} aria-label="Restaurar visão"><RotateCcw size={16} /></button>
      <button className={`bmap-btn text ${compareMode ? "on" : ""}`} aria-pressed={compareMode} onClick={() => setCompareMode(!compareMode)}><GitCompareArrows size={16} /> Modo comparar{compareMode ? ` (${compare.length}/3)` : ""}</button>
      <button className={`bmap-btn text ${asTable ? "on" : ""}`} aria-pressed={asTable} onClick={() => setAsTable(!asTable)}><Table2 size={16} /> Ver como tabela</button>
    </div>
    {asTable ? <table className="bmap-table"><caption>Municípios no mapa — {meta?.label ?? "índice combinado"} ({unit})</caption><thead><tr><th>Município</th><th>Região</th><th>{unit}</th><th>Atenção</th></tr></thead><tbody>{cities.filter((c) => visible.has(c.name)).sort((a, b) => values[b.name] - values[a.name]).map((c) => <tr key={c.name}><td><button onClick={() => click(c.name)}>{c.name}</button></td><td>{c.region}</td><td>{fmt(values[c.name])}</td><td>{attentionLabel[c.attention]}</td></tr>)}</tbody></table> :
    <svg className="bmap-svg" viewBox={`${vx} ${vy} ${vw} ${vh}`} role="group" aria-label="Mapa interativo da Bahia com 12 municípios. Use Tab para navegar e Enter para selecionar."
      onPointerDown={(e) => { if (zoom > 1) drag.current = { x: e.clientX, y: e.clientY }; }} onPointerUp={() => (drag.current = null)} onPointerLeave={() => (drag.current = null)}
      onPointerMove={(e) => { if (!drag.current) return; const k = vw / e.currentTarget.clientWidth; setPan((p) => ({ x: p.x - (e.clientX - drag.current!.x) * k, y: p.y - (e.clientY - drag.current!.y) * k })); drag.current = { x: e.clientX, y: e.clientY }; }}>
      <defs><pattern id="hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="7" height="7" fill="#F1F4F4" /><line x1="0" y1="0" x2="0" y2="7" stroke="#B9C6C6" strokeWidth="2" /></pattern></defs>
      <path d={BAHIA_GEO.border} className="bmap-state" />
      <path d={BAHIA_GEO.municipalities} className="bmap-muns" />
      {cities.map((c) => { const g = BAHIA_GEO.cities[c.code]; const on = visible.has(c.name); const inRegion = region === "all" || c.region === region; const sel = selected === c.name; const cmp = compare.includes(c.name);
        return <path key={c.code} d={g.d} fill={on ? ramp[step(values[c.name])] : "url(#hatch)"} opacity={inRegion ? 1 : 0.35} className={`bmap-city ${sel ? "sel" : ""} ${cmp ? "cmp" : ""}`} onClick={() => on && click(c.name)} onPointerEnter={() => setHover(c.name)} onPointerLeave={() => setHover(null)} />; })}
      {cities.map((c) => { const g = BAHIA_GEO.cities[c.code]; const on = visible.has(c.name); const sel = selected === c.name; const cmp = compare.includes(c.name); const r = (sel ? 11 : 8) / Math.sqrt(zoom); const o = OFF[c.name] ?? [1, 0];
        return <g key={c.name} tabIndex={on ? 0 : -1} role="button" aria-pressed={sel || cmp} aria-disabled={!on} className={`bmap-pin ${on ? "" : "off"}`}
          aria-label={`${c.name}, ${c.region}: ${fmt(values[c.name])} ${unit}. ${attentionLabel[c.attention]}.${cmp ? " Na comparação." : ""}`}
          onClick={() => on && click(c.name)} onKeyDown={(e) => { if (on && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); click(c.name); } }}
          onFocus={() => setHover(c.name)} onBlur={() => setHover(null)} onPointerEnter={() => setHover(c.name)} onPointerLeave={() => setHover(null)}>
          <Marker shape={shape} x={g.cx} y={g.cy} r={r} fill={on ? ramp[Math.max(step(values[c.name]), 1)] : "#D5DDDD"} />
          {cmp && <circle cx={g.cx} cy={g.cy} r={r + 5} className="bmap-ring" />}
          <text x={g.cx + o[0] * (r + 5)} y={g.cy + 4 + o[1] * 16} textAnchor={o[0] < 0 ? "end" : o[0] === 0 ? "middle" : "start"} fontSize={13 / Math.sqrt(zoom)} className="bmap-label">{c.name}</text></g>; })}
    </svg>}
    <div className="bmap-tip" aria-live="polite">{hv ? <><strong>{hv.name}</strong> · {hv.region} · <b>{fmt(values[hv.name])}</b> {unit} · {attentionLabel[hv.attention]}</> : "Aguardando dados dos municípios."}</div>
    <div className="bmap-legend" aria-label="Legenda"><span>Menos</span>{ramp.map((c, i) => <i key={c} style={{ background: c }} title={`Faixa ${i + 1} de 5`} />)}<span>Mais ({fmt(max)} {unit})</span><span className="hatch-key"><i className="hatch" /> Fora do filtro</span><span><svg width="16" height="16" aria-hidden><Marker shape={shape} x={8} y={8} r={6} fill="#12292C" /></svg> {meta?.shortLabel ?? "Todas"}</span></div>
  </div>;
}
