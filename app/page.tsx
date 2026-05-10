"use client";

import { useEffect, useState } from "react";

// Hilfsfunktionen (bleiben gleich)
const timeToMins = (t: string) => {
  if (!t) return 0;
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
};

const formatDate = (date: Date) => {
  return date.toLocaleDateString("de-DE", { 
    weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' 
  });
};

const getDayType = (date: Date) => {
  const day = date.getDay();
  if (day === 0) return "Sonn- und Feiertag";
  if (day === 6) return "Samstag";
  return "Montag - Freitag";
};

export default function Home() {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [time, setTime] = useState("");
  const [date, setDate] = useState("");
  
  const [stops, setStops] = useState<string[]>([]);
  const [connections, setConnections] = useState<any[]>([]);
  const [results, setResults] = useState<any[]>([]);
  const [mode, setMode] = useState<"search" | "monitor">("search");
  const [expandedTrip, setExpandedTrip] = useState<string | null>(null);

  const [showFromSuggest, setShowFromSuggest] = useState(false);
  const [showToSuggest, setShowToSuggest] = useState(false);

  useEffect(() => {
    fetch("/data/stops.json").then(res => res.json()).then(setStops);
    fetch("/data/connections.json").then(res => res.json()).then(setConnections);

    const jetzt = new Date();
    setTime(`${String(jetzt.getHours()).padStart(2, '0')}:${String(jetzt.getMinutes()).padStart(2, '0')}`);
    setDate(jetzt.toISOString().split('T')[0]);
  }, []);

  // NEU: Haltestellen tauschen
  const swapStations = () => {
    const temp = from;
    setFrom(to);
    setTo(temp);
    setResults([]); // Ergebnisse bei Tausch leeren für neue Suche
  };

  function handleSearch() {
    setExpandedTrip(null);
    if (!from) return;

    let searchDate = new Date(date);
    let searchMins = timeToMins(time);
    let foundResults: any[] = [];
    let dayOffset = 0;

    while (foundResults.length === 0 && dayOffset < 4) {
      const currentDayType = getDayType(searchDate);
      const currentFormattedDate = formatDate(searchDate);
      let dayOptions: any[] = [];

      connections.forEach((trip) => {
        if (trip.day_type !== currentDayType) return;
        const fIdx = trip.stops.findIndex((s: any) => s.name.toLowerCase() === from.toLowerCase());
        
        if (mode === "search") {
          const tIdx = trip.stops.findIndex((s: any) => s.name.toLowerCase() === to.toLowerCase());
          if (fIdx !== -1 && tIdx !== -1 && fIdx < tIdx) {
            const depMins = timeToMins(trip.stops[fIdx].time);
            if (dayOffset > 0 || depMins >= searchMins) {
              dayOptions.push({
                id: `dir-${trip.trip}-${dayOffset}`,
                type: "DIREKT",
                line: trip.line,
                departure: trip.stops[fIdx].time,
                arrival: trip.stops[tIdx].time,
                depMins,
                arrMins: timeToMins(trip.stops[tIdx].time),
                dest: trip.stops[trip.stops.length - 1].name,
                dateLabel: currentFormattedDate,
                isNextDay: dayOffset > 0,
                details: [{ line: trip.line, stops: trip.stops, startIdx: fIdx, endIdx: tIdx }]
              });
            }
          }
        } else {
          if (fIdx !== -1 && fIdx < trip.stops.length - 1) {
            const depMins = timeToMins(trip.stops[fIdx].time);
            if (dayOffset > 0 || depMins >= searchMins) {
              dayOptions.push({
                id: `mon-${trip.trip}-${dayOffset}`,
                type: "ABFAHRT",
                line: trip.line,
                departure: trip.stops[fIdx].time,
                depMins,
                dest: trip.stops[trip.stops.length - 1].name,
                dateLabel: currentFormattedDate,
                isNextDay: dayOffset > 0,
                details: [{ line: trip.line, stops: trip.stops, startIdx: fIdx, endIdx: trip.stops.length - 1 }]
              });
            }
          }
        }
      });

      if (mode === "search") {
        connections.forEach((trip1) => {
          if (trip1.day_type !== currentDayType) return;
          const fIdx = trip1.stops.findIndex((s: any) => s.name.toLowerCase() === from.toLowerCase());
          if (fIdx === -1) return;

          trip1.stops.slice(fIdx + 1).forEach((transferStop: any) => {
            const arr1Mins = timeToMins(transferStop.time);
            connections.forEach((trip2) => {
              if (trip2.day_type !== currentDayType || trip1.trip === trip2.trip) return;
              const uIdx = trip2.stops.findIndex((s: any) => s.name === transferStop.name);
              const tIdx = trip2.stops.findIndex((s: any) => s.name.toLowerCase() === to.toLowerCase());

              if (uIdx !== -1 && tIdx !== -1 && uIdx < tIdx) {
                const dep2Mins = timeToMins(trip2.stops[uIdx].time);
                if (dep2Mins >= arr1Mins + 2 && dep2Mins <= arr1Mins + 45) {
                  const depMins = timeToMins(trip1.stops[fIdx].time);
                  if (dayOffset > 0 || depMins >= searchMins) {
                    const arrivalMins = timeToMins(trip2.stops[tIdx].time);
                    const betterDirect = dayOptions.find(d => d.depMins === depMins && d.arrMins <= arrivalMins);
                    if (!betterDirect) {
                      dayOptions.push({
                        id: `trans-${trip1.trip}-${trip2.trip}-${dayOffset}`,
                        type: "UMSTIEG",
                        line: `${trip1.line} ➔ ${trip2.line}`,
                        departure: trip1.stops[fIdx].time,
                        arrival: trip2.stops[tIdx].time,
                        depMins,
                        arrMins: arrivalMins,
                        dest: trip2.stops[trip2.stops.length - 1].name,
                        dateLabel: currentFormattedDate,
                        isNextDay: dayOffset > 0,
                        details: [
                          { line: trip1.line, stops: trip1.stops, startIdx: fIdx, endIdx: trip1.stops.indexOf(transferStop) },
                          { line: trip2.line, stops: trip2.stops, startIdx: uIdx, endIdx: tIdx }
                        ]
                      });
                    }
                  }
                }
              }
            });
          });
        });
      }

      if (dayOptions.length > 0) {
        dayOptions.sort((a, b) => a.depMins - b.depMins);
        foundResults = dayOptions.slice(0, 8);
      } else {
        searchDate.setDate(searchDate.getDate() + 1);
        dayOffset++;
        searchMins = 0;
      }
    }
    setResults(foundResults);
  }

  return (
    <main className="min-h-screen bg-[#f1f5f9] text-slate-900 font-sans antialiased pb-20">
      <nav className="bg-[#003366] text-white shadow-xl border-b-4 border-[#006633]">
        <div className="max-w-5xl mx-auto px-6 py-5 flex justify-between items-center">
          <div className="flex items-center gap-4">
            <div className="bg-white text-[#003366] px-3 py-1 rounded font-black text-2xl italic tracking-tighter">OVR</div>
            <h1 className="text-lg font-bold leading-none uppercase hidden sm:block">Omnibusverkehr Rennsteig</h1>
          </div>
          <div className="flex bg-black/20 rounded-full p-1 border border-white/10">
            <button onClick={() => {setMode("search"); setResults([]);}} className={`px-5 py-2 rounded-full text-xs font-bold transition-all ${mode === "search" ? "bg-white text-[#003366] shadow-md" : "hover:text-white/80"}`}>SUCHE</button>
            <button onClick={() => {setMode("monitor"); setResults([]);}} className={`px-5 py-2 rounded-full text-xs font-bold transition-all ${mode === "monitor" ? "bg-white text-[#003366] shadow-md" : "hover:text-white/80"}`}>MONITOR</button>
          </div>
        </div>
      </nav>

      <div className="max-w-4xl mx-auto px-6 pt-10">
        <div className="bg-white rounded-3xl shadow-2xl p-8 border border-slate-200">
          <div className="relative grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] items-center gap-4 mb-8">
            <div className="relative">
              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-2 block pl-1">Abfahrt von</label>
              <input autoComplete="off" className="w-full bg-slate-50 border-2 border-slate-100 p-4 rounded-2xl focus:border-[#006633] outline-none transition-all font-bold text-lg" placeholder="Start..." value={from} onChange={(e) => {setFrom(e.target.value); setShowFromSuggest(true);}} />
              {showFromSuggest && (
                <div className="absolute z-50 w-full mt-2 bg-white border border-slate-200 rounded-2xl shadow-2xl max-h-64 overflow-y-auto">
                  {stops.filter(s => s.toLowerCase().includes(from.toLowerCase()) && from.length > 0).map(s => (
                    <div key={s} className="p-4 hover:bg-slate-50 cursor-pointer font-bold text-sm border-b last:border-0" onMouseDown={() => {setFrom(s); setShowFromSuggest(false);}}>{s}</div>
                  ))}
                </div>
              )}
            </div>

            {/* DER SWAP BUTTON */}
            {mode === "search" && (
              <button onClick={swapStations} className="bg-white border-2 border-slate-100 w-12 h-12 rounded-full flex items-center justify-center shadow-sm hover:border-[#006633] hover:text-[#006633] transition-all self-end mb-1 md:self-center md:mb-0 -mx-2 z-10 rotate-90 md:rotate-0" title="Haltestellen tauschen">
                <span className="text-xl font-bold">⇅</span>
              </button>
            )}

            <div className="relative">
              {mode === "search" && (
                <>
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-2 block pl-1">Zielort</label>
                  <input autoComplete="off" className="w-full bg-slate-50 border-2 border-slate-100 p-4 rounded-2xl focus:border-[#006633] outline-none transition-all font-bold text-lg" placeholder="Ziel..." value={to} onChange={(e) => {setTo(e.target.value); setShowToSuggest(true);}} />
                  {showToSuggest && (
                    <div className="absolute z-50 w-full mt-2 bg-white border border-slate-200 rounded-2xl shadow-2xl max-h-64 overflow-y-auto">
                      {stops.filter(s => s.toLowerCase().includes(to.toLowerCase()) && to.length > 0).map(s => (
                        <div key={s} className="p-4 hover:bg-slate-50 cursor-pointer font-bold text-sm border-b last:border-0" onMouseDown={() => {setTo(s); setShowToSuggest(false);}}>{s}</div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-4 items-center">
            <div className="flex flex-1 gap-4 w-full">
               <input type="date" className="flex-1 bg-slate-50 border-2 border-slate-100 p-4 rounded-2xl font-bold text-slate-600 outline-none focus:border-[#006633]" value={date} onChange={(e) => setDate(e.target.value)} />
               <input type="time" className="w-32 bg-slate-50 border-2 border-slate-100 p-4 rounded-2xl font-bold text-slate-600 outline-none focus:border-[#006633]" value={time} onChange={(e) => setTime(e.target.value)} />
            </div>
            <button onClick={handleSearch} className="w-full sm:w-auto bg-[#006633] hover:bg-[#004d26] text-white font-black px-12 py-5 rounded-2xl shadow-lg transition-all active:scale-95 uppercase italic tracking-tighter">Fahrt suchen</button>
          </div>
        </div>

        {/* Ergebnisse (bleiben gleich) */}
        <div className="mt-12 space-y-5">
          {results.map((r) => (
            <div key={r.id} className="group bg-white border border-slate-200 rounded-3xl overflow-hidden hover:shadow-xl hover:-translate-y-1 transition-all duration-300">
              <div className={`px-7 py-2 text-[10px] font-bold uppercase tracking-widest flex justify-between ${r.isNextDay ? 'bg-orange-50 text-orange-600' : 'bg-slate-50 text-slate-400'}`}>
                <span>{r.dateLabel}</span>
                {r.isNextDay && <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 bg-orange-500 rounded-full animate-pulse"></span> Spätere Verbindung</span>}
              </div>
              
              <div onClick={() => setExpandedTrip(expandedTrip === r.id ? null : r.id)} className="p-7 flex flex-wrap justify-between items-center cursor-pointer gap-4">
                <div className="flex items-center gap-6">
                  <div className={`w-16 h-16 flex flex-col items-center justify-center rounded-2xl font-black italic transition-colors ${r.type === 'UMSTIEG' ? 'bg-slate-100 text-[#006633]' : 'bg-[#003366] text-white group-hover:bg-[#006633]'}`}>
                    <span className="text-[9px] uppercase opacity-70 not-italic">Linie</span>
                    <span className="text-2xl leading-none">{r.line}</span>
                  </div>
                  <div>
                    <div className="text-3xl font-black tracking-tighter text-[#003366]">
                      {r.departure} {mode === "search" && <span className="text-slate-200 mx-1 font-light not-italic">→ {r.arrival}</span>}
                    </div>
                    <div className="text-[11px] font-bold text-slate-400 uppercase tracking-tight">
                      Richtung <span className="text-slate-800">{r.dest}</span> 
                      {r.type === "UMSTIEG" && <span className="ml-2 text-[#006633] border-b-2 border-[#006633]">Umstieg</span>}
                    </div>
                  </div>
                </div>
                <div className="text-right flex flex-col items-end gap-1">
                   {mode === "search" && <div className="text-xl font-black text-[#006633] italic">{r.arrMins - r.depMins} Min.</div>}
                   <div className="text-[9px] font-black text-slate-300 uppercase tracking-widest border border-slate-100 px-2 py-1 rounded-md">Details</div>
                </div>
              </div>

              {expandedTrip === r.id && (
                <div className="bg-slate-50 p-8 border-t border-slate-100 animate-in fade-in slide-in-from-top-2 duration-300">
                  {r.details.map((part: any, pIdx: number) => (
                    <div key={pIdx} className="mb-10 last:mb-0 relative border-l-4 border-[#003366]/10 ml-2 pl-6">
                      <div className="absolute -left-[14px] top-0 w-6 h-6 bg-[#003366] text-white text-[10px] flex items-center justify-center rounded-full font-bold italic">L{part.line}</div>
                      <div className="space-y-6">
                        {part.stops.map((s: any, sIdx: number) => {
                          const active = sIdx >= part.startIdx && sIdx <= part.endIdx;
                          return (
                            <div key={sIdx} className={`relative flex justify-between items-center ${active ? 'opacity-100' : 'opacity-25'}`}>
                              <span className={`text-sm font-bold uppercase tracking-tight ${active ? 'text-slate-700' : 'text-slate-400'}`}>{s.name}</span>
                              <span className={`font-mono font-bold text-sm ${active ? 'text-[#006633]' : 'text-slate-400'}`}>{s.time}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
          {results.length === 0 && from && <div className="text-center py-24 text-slate-300 font-bold uppercase tracking-[0.3em] border-4 border-dashed border-white rounded-[3rem]">Keine Fahrt gefunden</div>}
        </div>
      </div>
    </main>
  );
}