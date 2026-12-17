import { createFileRoute } from "@tanstack/react-router";
import { ClientOnly } from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRightLeft, ArrowUp, RotateCw, Undo2, BusFront, FileText, LocateFixed, MapPin, Navigation, Route as RouteIcon, Satellite, ShieldCheck, Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  distanceMeters,
  loadItinerary,
  parseItinerary,
  saveItinerary,
  shortName,
  type Itinerary,
} from "@/lib/itinerary";
import { buildRoute, type RouteResult } from "@/lib/routing";
import { LineSearch } from '@/components/LineSearch';
import { InstallApp } from '@/components/InstallApp';
import { directionName, officialRoute } from '@/lib/transit';
import { detectManeuvers, maneuverCue, maneuverText, progressOn, resample, type Maneuver } from '@/lib/maneuvers';

const RouteMap = lazy(() => import("@/components/RouteMap"));

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Rota Motorista — Buscar linhas de São Paulo e metropolitanas" },
      { name: "description", content: "Pesquise linhas da SPTrans e metropolitanas por número, carregue o itinerário oficial ou importe seu PDF de ida e volta." },
      { property: "og:title", content: "Rota Motorista — Busca de linhas e GPS de ônibus" },
      { property: "og:description", content: "Busque itinerários oficiais de São Paulo e linhas metropolitanas de Guarulhos pelo número da linha." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function fmt(m: number) {
  return m >= 1000 ? `${(m / 1000).toFixed(1).replace(".", ",")} km` : `${Math.round(m)} m`;
}

function distToLine(p: { lat: number; lon: number }, line: [number, number][]) {
  const k = Math.cos((p.lat * Math.PI) / 180) * 111320;
  let best = Infinity;
  for (let i = 0; i < line.length - 1; i++) {
    const ax = line[i]![1] * k, ay = line[i]![0] * 110540;
    const bx = line[i + 1]![1] * k, by = line[i + 1]![0] * 110540;
    const px = p.lon * k, py = p.lat * 110540;
    const dx = bx - ax, dy = by - ay;
    const t = dx || dy ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy))) : 0;
    best = Math.min(best, Math.hypot(px - (ax + t * dx), py - (ay + t * dy)));
  }
  return best;
}

function speak(text: string) {
  if (!("speechSynthesis" in window)) return;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "pt-BR";
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
}

function Index() {
  const [itinerary, setItinerary] = useState<Itinerary | null>(null);
  const [dir, setDir] = useState(0);
  const [screen, setScreen] = useState<"setup" | "nav">("setup");
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => setItinerary(loadItinerary()), []);

  async function onFile(file: File) {
    setLoading(true);
    setMsg({ text: "Lendo o PDF neste aparelho…" });
    try {
      const { extractPdfLines } = await import("@/lib/pdf");
      const parsed = parseItinerary(await extractPdfLines(file));
      if (!parsed.directions.length) {
        setMsg({ text: "Não encontrei paradas com latitude e longitude neste PDF.", error: true });
        return;
      }
      saveItinerary(parsed);
      setItinerary(parsed);
      setDir(0);
      setMsg({ text: `${parsed.directions.length} sentido(s) encontrados. Confira e escolha por onde começar.` });
    } catch (e) {
      console.error(e);
      setMsg({ text: "Não foi possível abrir este PDF.", error: true });
    } finally {
      setLoading(false);
    }
  }

  if (screen === "nav" && itinerary) {
    return (
      <Navigator
        itinerary={itinerary}
        dir={dir}
        onDir={setDir}
        onBack={() => setScreen("setup")}
      />
    );
  }

  return (
    <main className="app-shell min-h-screen bg-background text-foreground">
      <div className="relative z-[1] mx-auto w-full max-w-xl px-5 pb-12 pt-6 sm:px-6 sm:pt-8">
        <header className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="brand-mark grid h-11 w-11 place-items-center rounded-xl border border-primary/40 bg-primary/10 text-primary">
              <RouteIcon className="h-6 w-6" />
            </span>
            <div>
              <div className="font-display text-lg font-semibold uppercase tracking-[0.08em]">Rota<span className="text-primary">//</span>Motorista</div>
              <div className="font-display text-[9px] uppercase tracking-[0.24em] text-muted-foreground">Sistema de navegação</div>
            </div>
          </div>
          <div className="flex items-center gap-2 rounded-full border border-border bg-card/60 px-3 py-1.5 font-display text-[9px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            <span className="status-dot" /> Online
          </div>
        </header>

        <section className="mt-10 sm:mt-12" aria-labelledby="hero-title">
          <div className="flex items-center gap-3 font-display text-[10px] font-semibold uppercase tracking-[0.22em] text-primary">
            <Satellite className="h-4 w-4" /> Central de navegação <span className="hero-rule" />
          </div>
          <h1 id="hero-title" className="mt-4 font-display text-4xl font-semibold leading-[1.08] tracking-[-0.035em] sm:text-5xl">
            Sua rota.<span className="text-glow block text-primary">No seu comando.</span>
          </h1>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-muted-foreground sm:text-base">
            Localize o itinerário oficial e navegue por cada parada, com ida e volta no mesmo percurso da linha.
          </p>
        </section>

        <section className="mt-8" aria-labelledby="search-step">
          <div className="mb-3 flex items-center gap-2 font-display text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            <span className="text-primary">01</span><span className="h-px w-4 bg-border" /><span id="search-step">Localizar linha</span>
          </div>
          <LineSearch disabled={loading} onSelect={(it) => {
            saveItinerary(it);
            setItinerary(it);
            setDir(0);
            setMsg(null);
          }} />
        </section>

        <section className="mt-8 border-t border-border/70 pt-6" aria-labelledby="pdf-step">
          <div className="mb-3 flex items-center gap-2 font-display text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            <span className="text-primary">02</span><span className="h-px w-4 bg-border" /><span id="pdf-step">Itinerário local</span>
          </div>
          <label className="hud-panel group flex cursor-pointer items-center gap-4 rounded-2xl border-dashed p-4 transition hover:border-primary/70">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl border border-primary/30 bg-primary/10 text-primary transition group-hover:bg-primary/15">
              <FileText className="h-6 w-6" />
            </span>
            <span className="min-w-0 flex-1">
              <strong className="block font-display text-sm font-semibold uppercase tracking-wide">{loading ? "Lendo arquivo…" : "Importar itinerário em PDF"}</strong>
              <span className="mt-1 block text-xs text-muted-foreground">Processado apenas neste aparelho</span>
            </span>
            <span className="font-display text-lg text-primary">+</span>
            <input
              type="file"
              accept="application/pdf,.pdf"
              hidden
              disabled={loading}
              onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])}
            />
          </label>
          {msg && (
            <p role="status" className={`mt-3 rounded-xl border p-3 text-sm ${msg.error ? "border-destructive/50 bg-destructive/10 text-destructive" : "border-border bg-card/60 text-muted-foreground"}`}>
              {msg.text}
            </p>
          )}
        </section>

        {itinerary && (
          <section className="mt-8 border-t border-border/70 pt-6" aria-labelledby="route-step">
            <div className="mb-4 flex items-center gap-2 font-display text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
              <span className="text-primary">03</span><span className="h-px w-4 bg-border" /><span id="route-step">Rota carregada</span>
            </div>
            <div className="hud-panel hud-corners rounded-2xl p-4">
              <div className="flex items-start gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground"><BusFront className="h-5 w-5" /></span>
                <div className="min-w-0">
                  <div className="font-display text-[9px] uppercase tracking-[0.18em] text-primary">Percurso pronto</div>
                  <h2 className="mt-1 font-display text-xl font-semibold leading-tight">{itinerary.title}</h2>
                </div>
              </div>
              {itinerary.source && <p className="mt-4 border-t border-border/70 pt-3 text-[11px] leading-relaxed text-muted-foreground">
                Fonte: <a href={itinerary.source.source} target="_blank" rel="noreferrer" className="text-foreground underline decoration-primary/50 underline-offset-2">{itinerary.source.provider === 'sptrans' ? 'SPTrans' : 'ARTESP / EMTU'}</a>
                {' · '}Importado em {itinerary.source.importedAt.split('-').reverse().join('/')}
                {' · '}Válido até {itinerary.source.validUntil.replace(/^(\d{4})(\d{2})(\d{2})$/, '$3/$2/$1')}
              </p>}
            </div>
            <div className="mt-3 space-y-3">
              {itinerary.directions.map((d, i) => (
                <Button variant="outline"
                  key={i}
                  onClick={() => setDir(i)}
                  aria-pressed={dir === i}
                  className={`relative block h-auto w-full overflow-hidden whitespace-normal rounded-xl border p-4 text-left transition ${
                    dir === i ? "border-primary/70 bg-primary/10" : "border-border bg-card/50 hover:border-primary/40"
                  }`}
                >
                  <span className="flex items-center justify-between gap-3 text-[10px] font-bold uppercase tracking-[0.16em] text-primary">
                    <span>{directionName(d.kind, i)} · {d.stops.length} paradas</span>
                    {dir === i && <span className="status-dot shrink-0" />}
                  </span>
                  <strong className="mt-2 block font-display text-base font-semibold">{d.label}</strong>
                  <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">
                    De {shortName(d.stops[0]!.name)} até {shortName(d.stops.at(-1)!.name)}
                  </span>
                </Button>
              ))}
            </div>
            <Button size="lg" className="glow-primary mt-5 h-14 w-full rounded-xl font-display text-sm font-bold uppercase tracking-[0.12em]" onClick={() => setScreen("nav")}>
              <Navigation /> Iniciar navegação
            </Button>
          </section>
        )}

        <InstallApp />

        <div className="mt-8 flex items-start gap-3 rounded-xl border border-border/60 bg-card/35 p-3 text-[11px] leading-relaxed text-muted-foreground">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
          <p>Prepare a viagem com o ônibus parado. Durante a condução, não manuseie o celular.</p>
        </div>
      </div>
    </main>
  );
}

function ManeuverIcon({ m, small }: { m: Maneuver; small?: boolean }) {
  const c = small ? "h-5 w-5" : "h-9 w-9";
  if (m.type === "roundabout") return <RotateCw className={c} style={m.side === "left" ? { transform: "scaleX(-1)" } : undefined} />;
  if (m.type === "uturn") return <Undo2 className={c} style={{ transform: m.side === "right" ? "scaleX(-1) rotate(90deg)" : "rotate(90deg)" }} />;
  const deg = m.type === "slight" ? 40 : m.type === "sharp" ? 135 : 90;
  return <ArrowUp className={c} style={{ transform: `rotate(${m.side === "right" ? deg : -deg}deg)` }} />;
}

function Navigator({
  itinerary,
  dir,
  onDir,
  onBack,
}: {
  itinerary: Itinerary;
  dir: number;
  onDir: (d: number) => void;
  onBack: () => void;
}) {
  const direction = itinerary.directions[dir] ?? itinerary.directions[0]!;
  const stops = direction.stops;
  const [route, setRoute] = useState<RouteResult | null>(null);
  const [status, setStatus] = useState("Traçando percurso…");
  const [active, setActive] = useState(0);
  const [pos, setPos] = useState<{ lat: number; lon: number; heading: number | null } | null>(null);
  const [gps, setGps] = useState(false);
  const [voice, setVoice] = useState(true);
  const watch = useRef<number | null>(null);
  const lastManeuverSpoken = useRef(0);
  const voiceRef = useRef(voice);
  voiceRef.current = voice;

  useEffect(() => {
    let cancel = false;
    setRoute(null);
    setActive(0);
    const shape = officialRoute(itinerary, dir);
    if (shape) {
      const distance = shape.reduce((total, point, index) => {
        const prev = shape[index - 1];
        return prev ? total + distanceMeters({ lat: prev[0], lon: prev[1] }, { lat: point[0], lon: point[1] }) : total;
      }, 0);
      setRoute({ line: shape, distance, straightLegs: 0 });
      setStatus("");
      return;
    }
    const cacheKey = `rota-motorista:route:v2:${JSON.stringify(stops.map((s) => [s.lat, s.lon]))}`;
    try {
      const cached = localStorage.getItem(cacheKey);
      if (cached) {
        const saved = JSON.parse(cached) as RouteResult;
        if (Array.isArray(saved.line) && saved.line.length >= 2 && Number.isFinite(saved.distance)) {
          setRoute(saved);
          setStatus("");
          return;
        }
      }
    } catch { /* Invalid or unavailable cache: rebuild from source stops. */ }
    buildRoute(stops, (m) => !cancel && setStatus(m)).then((r) => {
      if (cancel) return;
      setRoute(r);
      setStatus("");
      try {
        localStorage.setItem(cacheKey, JSON.stringify(r));
      } catch {
        /* storage full */
      }
    });
    return () => {
      cancel = true;
    };
  }, [dir]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => {
    if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
    if ("speechSynthesis" in window) speechSynthesis.cancel();
  }, []);

  // Advance through stops as the bus passes them (also skips stops passed without stopping).
  useEffect(() => {
    if (!gps || !pos) return;
    let next = active;
    for (let i = active; i < Math.min(stops.length, active + 4); i++) {
      if (distanceMeters(pos, stops[i]!) < 45) next = i + 1;
    }
    if (next !== active) {
      setActive(next);
      const following = stops[next];
      if (voiceRef.current && following) {
        // Do not interrupt an upcoming turn with a stop announcement.
        setTimeout(() => {
          if (Date.now() - lastManeuverSpoken.current > 4000 && "speechSynthesis" in window && !speechSynthesis.speaking && voiceRef.current) speak(`Próxima parada: ${shortName(following.name)}`);
        }, 0);
      } else if (voiceRef.current && next >= stops.length) speak("Fim do itinerário.");
    }
  }, [pos]); // eslint-disable-line react-hooks/exhaustive-deps

  const track = useMemo(() => (route ? resample(route.line, 10) : null), [route]);
  const maneuvers = useMemo(() => (route ? detectManeuvers(route.line) : []), [route]);
  const progHint = useRef<number | undefined>(undefined);
  const along = useMemo(() => {
    if (!pos || !track || !track.pts.length) return null;
    const r = progressOn(track, pos, progHint.current);
    progHint.current = r.index;
    return r.along;
  }, [pos, track]);
  const upcoming = useMemo(() => {
    if (along === null) return maneuvers.slice(0, 2);
    return maneuvers.filter((m) => m.at >= along - 10).slice(0, 2);
  }, [maneuvers, along]);
  const nextMan = upcoming[0];
  const distMan = nextMan && along !== null ? nextMan.at - along : null;
  const announced = useRef<Record<string, true>>({});
  useEffect(() => { announced.current = {}; progHint.current = undefined; }, [route]);
  const offRoute = useMemo(() => (pos && route ? distToLine(pos, route.line) > 80 : false), [pos, route]);
  useEffect(() => {
    if (!gps || offRoute || active >= stops.length || !nextMan || distMan === null || !voice) return;
    const key = `${nextMan.at}`;
    const cue = maneuverCue(distMan, !!announced.current[key + "f"], !!announced.current[key + "n"]);
    if (!cue) return;
    lastManeuverSpoken.current = Date.now();
    announced.current[key + "f"] = true;
    if (cue === "near") announced.current[key + "n"] = true;
    const instruction = maneuverText(nextMan);
    const then = cue === "near" && upcoming[1] && upcoming[1].at - nextMan.at < 120
      ? `, depois ${maneuverText(upcoming[1]).toLowerCase()}` : "";
    speak(distMan <= 15 ? `${instruction} agora${then}` : `Em ${Math.max(20, Math.round(distMan / (cue === "far" ? 50 : 10)) * (cue === "far" ? 50 : 10))} metros, ${instruction.toLowerCase()}${then}`);
  }, [gps, offRoute, active, stops.length, distMan, nextMan, upcoming, voice]);
  const prevOff = useRef(false);
  useEffect(() => {
    if (gps && offRoute && !prevOff.current && voiceRef.current) speak("Atenção, você saiu do percurso da linha.");
    prevOff.current = offRoute;
  }, [offRoute, gps]);

  function toggleVoice() {
    if (voice && "speechSynthesis" in window) speechSynthesis.cancel();
    else speak("Avisos de voz ativados.");
    setVoice((v) => !v);
  }

  function toggleGps() {
    if (gps) {
      if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
      watch.current = null;
      setGps(false);
      if ("speechSynthesis" in window) speechSynthesis.cancel();
      return;
    }
    if (!("geolocation" in navigator)) return setStatus("Este aparelho não tem GPS disponível.");
    if (voice) speak("GPS iniciado. Siga o percurso da linha.");
    setGps(true);
    watch.current = navigator.geolocation.watchPosition(
      (p) => {
        setPos({ lat: p.coords.latitude, lon: p.coords.longitude, heading: p.coords.heading });
        setStatus("");
      },
      (error) => {
        if (error.code !== 1) {
          setStatus("Aguardando sinal do GPS…");
          return;
        }
        setStatus("Permita o acesso à localização para usar o GPS.");
        setGps(false);
        if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
        watch.current = null;
      },
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 },
    );
  }

  const finished = active >= stops.length;
  const next = stops[Math.min(active, stops.length - 1)]!;
  const other = itinerary.directions.length > 1 ? (dir + 1) % itinerary.directions.length : null;

  const distNext = !finished && pos ? distanceMeters(pos, next) : null;
  const after = stops[active + 1];

  return (
    <main className="navigation-shell fixed inset-0 overflow-hidden bg-background">
      <div className="absolute inset-0">
        <ClientOnly fallback={<div className="h-full bg-muted" />}>
          <Suspense fallback={<div className="h-full bg-muted" />}>
            <RouteMap clean={gps} stops={stops} line={route?.line ?? []} activeIndex={active} position={pos} follow={gps && !!pos} />
          </Suspense>
        </ClientOnly>
      </div>

      <div className="navigation-top pointer-events-none absolute inset-x-0 top-0 z-[600] space-y-2 px-3">
        <div className="navigation-shadow pointer-events-auto overflow-hidden rounded-2xl bg-navigation-panel text-navigation-panel-foreground">
          {nextMan && !finished && (
            <div className="flex items-center gap-3 border-b border-navigation-panel-foreground/15 p-3">
              <span className="grid h-14 w-14 shrink-0 place-items-center rounded-xl bg-navigation-accent text-navigation-accent-foreground">
                <ManeuverIcon m={nextMan} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-3xl font-black leading-none">{distMan !== null ? fmt(Math.max(0, distMan)) : "—"}</div>
                <div className="mt-1 line-clamp-2 text-base font-bold leading-tight">{maneuverText(nextMan)}</div>
              </div>
              {upcoming[1] && (
                <div className="flex shrink-0 flex-col items-center text-[10px] font-semibold opacity-75">
                  <span className="grid h-8 w-8 place-items-center rounded-lg bg-navigation-panel-foreground/10"><ManeuverIcon m={upcoming[1]} small /></span>
                  depois
                </div>
              )}
            </div>
          )}
          <div className="flex items-center gap-3 px-3 py-2">
            <MapPin className="h-5 w-5 shrink-0 text-navigation-accent" />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold leading-tight">
                {finished ? "Itinerário concluído" : shortName(next.name)}
              </div>
              {!finished && after && <div className="truncate text-xs opacity-70">Depois: {shortName(after.name)}</div>}
            </div>
            <div className="shrink-0 text-right text-base font-black">
              {finished ? "Fim" : distNext !== null ? fmt(distNext) : `#${active + 1}`}
            </div>
          </div>
        </div>
        {offRoute && (
          <div className="navigation-shadow rounded-xl bg-destructive p-3 text-center font-bold text-destructive-foreground">
            Fora do percurso da linha
          </div>
        )}
        {status && (
          <div className="navigation-shadow rounded-xl bg-navigation-surface p-2 text-center text-sm text-navigation-foreground">{status}</div>
        )}
      </div>

      {gps && !finished ? (
        <div className="navigation-bottom absolute inset-x-0 bottom-0 z-[600] px-3">
          <div className="navigation-shadow flex items-center gap-2 rounded-full bg-navigation-surface/90 p-1.5 text-navigation-foreground backdrop-blur">
            <div className="min-w-0 flex-1 truncate px-3 text-sm font-bold">
              {active + 1} de {stops.length}{route && <span className="font-semibold opacity-60"> · {fmt(route.distance)}</span>}
            </div>
            <Button variant="ghost" size="icon" className="h-11 w-11 rounded-full" onClick={toggleVoice} aria-label="Voz" aria-pressed={voice}>
              {voice ? <Volume2 /> : <VolumeX />}
            </Button>
            <Button variant="secondary" className="h-11 rounded-full px-4 font-bold" onClick={toggleGps}>Parar</Button>
          </div>
        </div>
      ) : (
      <div className="navigation-bottom absolute inset-x-0 bottom-0 z-[600] px-3">
        <div className="navigation-shadow rounded-3xl bg-navigation-surface p-3 text-navigation-foreground">
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="icon" className="h-12 w-12 shrink-0 rounded-full" onClick={onBack} aria-label="Voltar">
              <ArrowLeft />
            </Button>
            <div className="min-w-0 flex-1 text-center">
              <div className="text-lg font-black leading-tight">
                {finished ? "Concluído" : `${active + 1} de ${stops.length}`}
                {route && <span className="font-semibold opacity-60"> · {fmt(route.distance)}</span>}
              </div>
              <div className="truncate text-xs opacity-70">
                {directionName(direction.kind, dir)} · {direction.label}
              </div>
            </div>
            <Button variant="ghost" size="icon" className="h-12 w-12 shrink-0 rounded-full" onClick={toggleVoice} aria-label="Voz" aria-pressed={voice}>
              {voice ? <Volume2 /> : <VolumeX />}
            </Button>
          </div>
          <div className="mt-2 flex gap-2">
            {finished && other !== null ? (
              <Button size="lg" className="h-14 flex-1 rounded-2xl text-base font-bold" onClick={() => onDir(other)}>
                <ArrowRightLeft /> Começar {directionName(itinerary.directions[other]?.kind, other).toLowerCase()}
              </Button>
            ) : (
              <Button size="lg" variant={gps ? "secondary" : "default"} className="h-14 flex-1 rounded-2xl text-base font-bold" onClick={toggleGps}>
                <LocateFixed /> {gps ? "Parar GPS" : "Iniciar GPS"}
              </Button>
            )}
            {other !== null && !finished && (
              <Button size="lg" variant="outline" className="h-14 rounded-2xl" onClick={() => onDir(other)} aria-label="Trocar sentido">
                <ArrowRightLeft />
              </Button>
            )}
          </div>
          {!finished && (
            <div className="mt-2 flex justify-between px-2 text-sm">
              <Button variant="ghost" size="sm" className="opacity-70 disabled:opacity-30" disabled={active === 0} onClick={() => setActive((a) => Math.max(0, a - 1))}>
                Parada anterior
              </Button>
              <Button variant="ghost" size="sm" className="opacity-70" onClick={() => setActive((a) => a + 1)}>
                Pular parada
              </Button>
            </div>
          )}
        </div>
      </div>
      )}
    </main>
  );
}
