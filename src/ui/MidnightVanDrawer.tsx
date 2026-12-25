import { Clock, Sparkles } from 'lucide-react';
import { INGREDIENTS, RELICS } from '../sim/data';
import { useGameStore } from '../sim/store';
import type { IngredientId } from '../sim/types';
import { soundEngine } from '../audio/soundEngine';
import { HoverModal } from './HoverModal';

export function MidnightVanDrawer() {
  const van = useGameStore((s) => s.midnightVan);
  const cash = useGameStore((s) => s.cash);
  const buyVanOffer = useGameStore((s) => s.buyVanOffer);
  const setActiveDrawer = useGameStore((s) => s.setActiveDrawer);

  const now = Date.now();
  const countdownSec = van.isParked
    ? Math.max(0, Math.round((van.departsAt - now) / 1000))
    : Math.max(0, Math.round((van.nextArrivalAt - now) / 1000));

  const mm = Math.floor(countdownSec / 60);
  const ss = String(countdownSec % 60).padStart(2, '0');

  return (
    <HoverModal
      seal="闇"
      title="Midnight Van"
      subtitle="Rare black-market spices and golden relics rolled through the rain."
      maxWidthClass="max-w-2xl"
      onClose={() => setActiveDrawer(null)}
    >
      <div className="flex flex-col gap-4">
        {/* Large Arrival / Departure Timer Hero Pill */}
        <div
          className={`rounded-2xl p-4 border flex items-center justify-between gap-4 ${
            van.isParked
              ? 'bg-gradient-to-r from-[#d9463c]/22 via-[#ffb460]/18 to-[#7c3aed]/18 border-[#ffd089]/60 shadow-[0_0_24px_rgba(255,159,67,0.18)]'
              : 'bg-[#f6efe4]/[0.04] border-[#ffb460]/20'
          }`}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[11px] font-mono font-bold uppercase tracking-wider text-[#ffd089]">
              {van.isParked ? (
                <>
                  <span className="w-2 h-2 rounded-full bg-[#38d980] animate-pulse" />
                  <span>Parked at Alley Mouth · Departs In</span>
                </>
              ) : (
                <>
                  <Clock className="w-3.5 h-3.5 text-[#cec0ae]" />
                  <span className="text-[#cec0ae]">En Route · Next Arrival</span>
                </>
              )}
            </div>
            <p className="text-xs text-[#dfd3c3] mt-1">
              {van.isParked
                ? 'Grab rare spice vials and hammered relics before the taillights fade.'
                : 'Arrives every 6–8 minutes with limited-run spices and permanent relics.'}
            </p>
          </div>
          <div className="font-mono text-3xl sm:text-4xl font-bold text-[#ffd089] tabular-nums shrink-0 drop-shadow-[0_0_12px_rgba(255,180,96,0.3)]">
            {mm}:{ss}
          </div>
        </div>

        {van.isParked && van.stock.length === 0 && (
          <div className="rounded-2xl border border-[#38d980]/30 bg-[#38d980]/10 p-6 text-center text-sm text-[#a6f5c7]">
            <Sparkles className="w-5 h-5 mx-auto mb-2" />
            Every black-market spice and relic is already in your kitchen!
          </div>
        )}

        <div className="flex flex-col gap-2.5">
          {van.stock.map((offer) => {
            const isIng = offer.kind === 'ingredient_unlock';
            const ing = isIng ? INGREDIENTS[offer.refId as IngredientId] : null;
            const relic = !isIng ? RELICS.find((r) => r.id === offer.refId) : null;
            const name = ing?.name ?? relic?.name ?? offer.refId;
            const desc = ing?.description ?? relic?.description ?? '';
            const canBuy = van.isParked && !offer.purchased && cash >= offer.cost;

            return (
              <div
                key={offer.id}
                className="lacquer-card rounded-2xl p-3.5 flex items-center justify-between gap-4 hover:border-[#c084fc]/50"
              >
                <div className="min-w-0">
                  <span
                    className={`inline-block text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded-md border ${
                      isIng
                        ? 'bg-[#7c3aed]/25 border-[#c4b5fd]/40 text-[#ddd6fe]'
                        : 'bg-[#ffb460]/18 border-[#ffd089]/45 text-[#ffe1b3]'
                    }`}
                  >
                    {isIng ? 'Black-Market Spice' : 'Golden Relic'}
                  </span>
                  <div className="font-display text-2xl leading-tight text-[#faf3e6] mt-1">
                    {name}
                  </div>
                  <p className="text-xs text-[#cfc2b1] mt-0.5">{desc}</p>
                </div>

                <button
                  type="button"
                  disabled={!canBuy}
                  onClick={() => {
                    soundEngine.unlock();
                    if (buyVanOffer(offer.id)) soundEngine.playChime(true);
                  }}
                  className={`px-4 py-2.5 rounded-xl font-mono text-xs font-bold shrink-0 tabular-nums transition ${
                    offer.purchased
                      ? 'bg-[#38d980]/15 border border-[#38d980]/40 text-[#5ef29d]'
                      : canBuy
                        ? 'bg-gradient-to-b from-[#ffb85f] to-[#e88a2e] hover:from-[#ffc77c] hover:to-[#f09b40] text-[#1a1008] shadow-[0_6px_18px_rgba(255,159,67,0.32)] cursor-pointer active:scale-95'
                        : 'bg-[#f6efe4]/[0.07] text-[#a39484] cursor-not-allowed'
                  }`}
                >
                  {offer.purchased ? 'OWNED' : `¥${offer.cost.toLocaleString()}`}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </HoverModal>
  );
}
