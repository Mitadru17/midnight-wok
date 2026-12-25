import { useMemo, useState } from 'react';
import { ArrowRight, Lock, Sparkles, Trash2 } from 'lucide-react';
import { BASE_DISHES, INGREDIENTS, TRAITS } from '../sim/data';
import { getMysteryGraph } from '../sim/spiceLab';
import { useGameStore } from '../sim/store';
import { HoverModal } from './HoverModal';

export function GrimoireDrawer() {
  const recipes = useGameStore((s) => s.recipes);
  const slots = useGameStore((s) => s.slots);
  const discoveredMutations = useGameStore((s) => s.discoveredMutations);
  const selectedSlotIndex = useGameStore((s) => s.selectedSlotIndex) ?? 0;
  const assignRecipeToSlot = useGameStore((s) => s.assignRecipeToSlot);
  const deleteRecipe = useGameStore((s) => s.deleteRecipe);
  const getMutationMatrix = useGameStore((s) => s.getMutationMatrix);
  const setActiveDrawer = useGameStore((s) => s.setActiveDrawer);
  const pushToast = useGameStore((s) => s.pushToast);

  const [tab, setTab] = useState<'recipes' | 'matrix'>('recipes');
  const matrix = useMemo(() => getMutationMatrix(), [getMutationMatrix]);
  const graph = useMemo(
    () => getMysteryGraph(discoveredMutations, matrix),
    [discoveredMutations, matrix],
  );
  const progressPct = Math.round(
    (graph.discoveredCount / Math.max(1, graph.totalCount)) * 100,
  );

  const handleServeAll = (recipeId: string, recipeName: string) => {
    let assigned = 0;
    for (const slot of slots) {
      if (slot.itemType && slot.itemType !== 'drink_bar' && slot.itemType !== 'lantern_arch' && slot.itemType !== 'scooter_pad' && slot.itemType !== 'auto_mixer') {
        assignRecipeToSlot(slot.index, recipeId);
        assigned += 1;
      }
    }
    pushToast(
      assigned > 0 ? `Serving "${recipeName}" across ${assigned} stalls!` : `Saved "${recipeName}"`,
      '#ffd089',
    );
  };

  return (
    <HoverModal
      seal="譜"
      title="Grimoire"
      subtitle="Your saved signature menu and secret spice mutation discoveries."
      maxWidthClass="max-w-3xl"
      onClose={() => setActiveDrawer(null)}
      bodyClassName="flex-1 min-h-0 flex flex-col overflow-hidden"
    >
      {/* Clean 2-Tab Bar + Discovery Progress */}
      <div className="px-4 sm:px-5 pt-3 pb-3 border-b border-[#ffb460]/12 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shrink-0">
        <div className="inline-flex p-1 rounded-xl bg-black/45 border border-[#ffb460]/20 self-start">
          <button
            type="button"
            onClick={() => setTab('recipes')}
            className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
              tab === 'recipes'
                ? 'bg-[#ffb460]/24 text-[#ffd089] shadow-[inset_0_1px_0_rgba(255,230,190,0.2)]'
                : 'text-[#cec0ae] hover:text-[#faf3e6]'
            }`}
          >
            My Menu ({recipes.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('matrix')}
            className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
              tab === 'matrix'
                ? 'bg-[#ffb460]/24 text-[#ffd089] shadow-[inset_0_1px_0_rgba(255,230,190,0.2)]'
                : 'text-[#cec0ae] hover:text-[#faf3e6]'
            }`}
          >
            Discoveries ({graph.discoveredCount}/{graph.totalCount})
          </button>
        </div>

        <div className="flex items-center gap-2.5 min-w-[190px]">
          <Sparkles className="w-3.5 h-3.5 text-[#facc15] shrink-0" />
          <div className="flex-1">
            <div className="flex justify-between text-[11px] font-mono leading-none mb-1">
              <span className="text-[#cec0ae]">DISCOVERED</span>
              <span className="text-[#ffd089] font-bold tabular-nums">{progressPct}%</span>
            </div>
            <div className="h-1.5 bg-[#f6efe4]/10 rounded-full overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#ff9f43] via-[#facc15] to-[#c084fc] transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Scrollable Tab Content */}
      <div className="p-4 sm:p-5 flex-1 min-h-0 overflow-y-auto">
        {tab === 'recipes' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {recipes.map((r) => (
              <div
                key={r.id}
                className="lacquer-card rounded-2xl p-3.5 flex flex-col justify-between gap-2.5"
              >
                <div className="flex flex-col gap-2">
                  <div className="flex justify-between items-start gap-2">
                    <div className="min-w-0">
                      <div className="font-display text-[1.35rem] leading-tight text-[#faf3e6] truncate">
                        {r.name}
                      </div>
                      <div className="text-xs font-mono text-[#cec0ae] mt-0.5 tabular-nums">
                        {BASE_DISHES[r.baseDishId].name} ·{' '}
                        <span className="text-[#ffd089] font-bold">¥{r.unitPrice}</span> (
                        {r.priceMultiplier}×)
                      </div>
                    </div>
                    {recipes.length > 1 && (
                      <button
                        type="button"
                        onClick={() => deleteRecipe(r.id)}
                        aria-label={`Delete ${r.name}`}
                        className="p-1.5 rounded-lg text-[#b4a493] hover:text-[#ff8a80] hover:bg-[#d9463c]/20 cursor-pointer transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-1">
                    {r.traits.map((t) => (
                      <span
                        key={t}
                        className="px-2 py-0.5 rounded-md text-[11px] font-mono bg-[#0c090d]/75 border border-[#f6efe4]/12"
                        style={{ color: TRAITS[t].color }}
                      >
                        {TRAITS[t].name}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => handleServeAll(r.id, r.name)}
                    className="flex-1 py-2 px-3 rounded-xl bg-gradient-to-b from-[#ffb85f] to-[#e88a2e] hover:from-[#ffc77c] hover:to-[#f09b40] text-[#1a1008] text-xs font-bold cursor-pointer transition active:scale-[0.98]"
                  >
                    Serve All Stalls
                  </button>
                  <button
                    type="button"
                    onClick={() => assignRecipeToSlot(selectedSlotIndex, r.id)}
                    className="px-3 py-2 rounded-xl bg-[#f6efe4]/[0.07] hover:bg-[#ffb460]/18 border border-[#ffb460]/25 text-[#f6efe4] text-xs font-mono font-semibold cursor-pointer transition active:scale-95"
                  >
                    #{selectedSlotIndex + 1}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === 'matrix' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {graph.edges.map((e, i) => (
              <div
                key={i}
                className={`rounded-xl px-3 py-2.5 border flex items-center text-xs font-mono transition ${
                  e.discovered
                    ? 'border-[#ffd089]/40 bg-gradient-to-r from-[#ffb460]/[0.12] to-transparent text-[#f6efe4]'
                    : 'border-[#f6efe4]/10 bg-[#f6efe4]/[0.02] text-[#a39484]'
                }`}
              >
                {e.discovered ? (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-semibold" style={{ color: TRAITS[e.fromTrait].color }}>
                      {TRAITS[e.fromTrait].name}
                    </span>
                    <span className="text-[#cec0ae]">+ {INGREDIENTS[e.ingredientId].shortName}</span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#ffd089]" />
                    <span className="font-bold" style={{ color: TRAITS[e.toTrait].color }}>
                      {TRAITS[e.toTrait].name}
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <Lock className="w-3.5 h-3.5 text-[#a39484] shrink-0" />
                    <span>
                      ??? + <strong className="text-[#cfc2b1]">{INGREDIENTS[e.ingredientId].shortName}</strong> → ???
                    </span>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </HoverModal>
  );
}
