import { useMemo, useState } from 'react';
import { ArrowRight, BookOpen, Lock, Trash2, X } from 'lucide-react';
import { BASE_DISHES, INGREDIENTS, TRAITS } from '../sim/data';
import { getMysteryGraph } from '../sim/spiceLab';
import { useGameStore } from '../sim/store';

export function GrimoireDrawer() {
  const recipes = useGameStore((s) => s.recipes);
  const discoveredMutations = useGameStore((s) => s.discoveredMutations);
  const selectedSlotIndex = useGameStore((s) => s.selectedSlotIndex) ?? 0;
  const assignRecipeToSlot = useGameStore((s) => s.assignRecipeToSlot);
  const deleteRecipe = useGameStore((s) => s.deleteRecipe);
  const getMutationMatrix = useGameStore((s) => s.getMutationMatrix);
  const setActiveDrawer = useGameStore((s) => s.setActiveDrawer);

  const [tab, setTab] = useState<'recipes' | 'matrix'>('recipes');
  const matrix = useMemo(() => getMutationMatrix(), [getMutationMatrix]);
  const graph = useMemo(() => getMysteryGraph(discoveredMutations, matrix), [discoveredMutations, matrix]);

  return (
    <div className="fixed top-20 bottom-20 left-3 z-30 w-[400px] max-w-[calc(100vw-24px)] hud-panel rounded-2xl flex flex-col overflow-hidden pointer-events-auto">
      <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <BookOpen className="w-4 h-4 text-[#ff9f43]" />
          <h2 className="font-display text-2xl tracking-wide text-[#fff3e0]">Recipe Grimoire</h2>
        </div>
        <button type="button" onClick={() => setActiveDrawer(null)} className="p-1 text-zinc-400 hover:text-white cursor-pointer">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="px-4 pt-3 flex gap-2">
        <button
          type="button"
          onClick={() => setTab('recipes')}
          className={`flex-1 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
            tab === 'recipes' ? 'bg-[#ff9f43]/25 text-[#ffbe76] border border-[#ff9f43]/50' : 'bg-white/5 text-zinc-400'
          }`}
        >
          Saved Dishes ({recipes.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('matrix')}
          className={`flex-1 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
            tab === 'matrix' ? 'bg-[#ff9f43]/25 text-[#ffbe76] border border-[#ff9f43]/50' : 'bg-white/5 text-zinc-400'
          }`}
        >
          Mystery Graph ({graph.discoveredCount}/{graph.totalCount})
        </button>
      </div>

      <div className="p-4 flex-1 overflow-y-auto flex flex-col gap-2">
        {tab === 'recipes' &&
          recipes.map((r) => (
            <div key={r.id} className="rounded-xl bg-white/5 border border-white/10 p-3 flex flex-col gap-1.5">
              <div className="flex justify-between items-start gap-2">
                <div>
                  <div className="font-semibold text-sm text-white">{r.name}</div>
                  <div className="text-[10px] font-mono text-zinc-400">
                    {BASE_DISHES[r.baseDishId].name} · ¥{r.unitPrice} ({r.priceMultiplier}x)
                  </div>
                </div>
                {recipes.length > 1 && (
                  <button
                    type="button"
                    onClick={() => deleteRecipe(r.id)}
                    className="p-1 text-zinc-500 hover:text-[#ff4d4f] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1">
                {r.traits.map((t) => (
                  <span
                    key={t}
                    className="px-1.5 py-0.5 rounded text-[9px] font-mono bg-black/40 border border-white/10"
                    style={{ color: TRAITS[t].color }}
                  >
                    {TRAITS[t].name}
                  </span>
                ))}
              </div>
              <button
                type="button"
                onClick={() => assignRecipeToSlot(selectedSlotIndex, r.id)}
                className="mt-1 py-1.5 rounded-lg bg-[#ff9f43]/20 hover:bg-[#ff9f43]/35 border border-[#ff9f43]/40 text-[#ffbe76] text-[11px] font-medium cursor-pointer"
              >
                Assign to Slot #{selectedSlotIndex + 1}
              </button>
            </div>
          ))}

        {tab === 'matrix' &&
          graph.edges.map((e, i) => (
            <div
              key={i}
              className={`rounded-lg px-2.5 py-2 border flex items-center justify-between text-[11px] font-mono ${
                e.discovered ? 'border-[#ff9f43]/35 bg-[#ff9f43]/8' : 'border-white/6 bg-white/3 opacity-60'
              }`}
            >
              {e.discovered ? (
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span style={{ color: TRAITS[e.fromTrait].color }}>{TRAITS[e.fromTrait].name}</span>
                  <span className="text-zinc-500">+ {INGREDIENTS[e.ingredientId].shortName}</span>
                  <ArrowRight className="w-3 h-3 text-zinc-500" />
                  <span className="font-bold" style={{ color: TRAITS[e.toTrait].color }}>
                    {TRAITS[e.toTrait].name}
                  </span>
                </div>
              ) : (
                <div className="flex items-center gap-2 text-zinc-500">
                  <Lock className="w-3 h-3" />
                  <span>??? + {INGREDIENTS[e.ingredientId].shortName} → ???</span>
                </div>
              )}
            </div>
          ))}
      </div>
    </div>
  );
}
