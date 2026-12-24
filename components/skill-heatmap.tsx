import type { GroupStat } from "@/lib/growth";

function cellClass(weakPct: number, n: number) {
  if (n === 0) return "bg-slate-50 text-slate-400";
  if (weakPct >= 50) return "bg-rose-100 text-rose-900";
  if (weakPct >= 30) return "bg-amber-100 text-amber-900";
  return "bg-emerald-50 text-emerald-900";
}

// Every group gets the same columns, whether or not it has data for them, so a number always sits under its own
// heading. The first two columns stay in place while the skills move left and right.
export default function SkillHeatmap({ groups, title }: { groups: GroupStat[]; title: string }) {
  const columns = new Map<string, { label: string; camera: boolean }>();
  for (const g of groups) for (const s of g.skills) if (!columns.has(s.key)) columns.set(s.key, { label: s.label.replace(" (on camera)", ""), camera: s.key.startsWith("presence:") });
  const keys = [...columns.keys()].sort((a, b) => Number(columns.get(a)!.camera) - Number(columns.get(b)!.camera));
  const spoken = keys.filter((k) => !columns.get(k)!.camera).length;
  const camera = keys.length - spoken;
  const first = "sticky left-0 z-10 w-[132px] min-w-[132px] max-w-[132px] sm:w-[180px] sm:min-w-[180px] sm:max-w-[180px]";
  const second = "sticky left-[132px] z-10 w-[72px] min-w-[72px] border-r border-slate-200 text-center sm:left-[180px]";

  return (
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={`${title} by skill, scrolls left and right`}>
      <table className="w-full border-separate border-spacing-0 text-sm">
        <thead className="text-xs text-slate-600">
          {camera > 0 && <tr><th className={`${first} bg-slate-50`} /><th className={`${second} bg-slate-50`} /><th colSpan={spoken} className="bg-slate-50 px-3 pt-3 text-left font-bold text-indigo-700">From spoken answers</th><th colSpan={camera} className="border-l border-slate-200 bg-slate-50 px-3 pt-3 text-left font-bold text-violet-700">On camera, video interviews only</th></tr>}
          <tr>
            <th className={`${first} border-b border-slate-200 bg-slate-50 px-3 py-3 text-left font-semibold`}>{title}</th>
            <th className={`${second} border-b border-slate-200 bg-slate-50 px-2 py-3 font-semibold`}>Students</th>
            {keys.map((k, i) => <th key={k} className={`min-w-[108px] border-b border-slate-200 bg-slate-50 px-2 py-3 text-center font-semibold leading-4 ${i === spoken ? "border-l" : ""}`}>{columns.get(k)!.label}</th>)}
          </tr>
        </thead>
        <tbody>
          {groups.map((g) => {
            const byKey = new Map(g.skills.map((s) => [s.key, s]));
            return (
              <tr key={g.name}>
                <th scope="row" className={`${first} border-b border-slate-100 bg-white px-3 py-3 text-left font-semibold text-slate-900`}>{g.name}{g.smallSample && <span className="mt-1 block text-[11px] font-normal text-slate-500">Few students</span>}</th>
                <td className={`${second} border-b border-slate-100 bg-white px-2 py-3 text-slate-700`}>{g.students}</td>
                {keys.map((k, i) => { const s = byKey.get(k); const n = s?.n ?? 0; return (
                  <td key={k} className={`border-b border-slate-100 p-1.5 text-center ${i === spoken ? "border-l border-l-slate-200" : ""}`}><div className={`rounded-lg px-1 py-2 ${cellClass(s?.weakPct ?? 0, n)}`}>{n ? <><b className="block text-sm">{s!.weakPct}%</b><span className="block text-[11px] opacity-80">avg {s!.avg}</span></> : <span className="block py-1.5 text-xs">No data</span>}</div></td>
                ); })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
