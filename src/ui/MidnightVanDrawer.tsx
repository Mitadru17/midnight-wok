import { Truck, X } from 'lucide-react';
import { INGREDIENTS, RELICS } from '../sim/data';
import { useGameStore } from '../sim/store';
import type { IngredientId } from '../sim/types';
import { soundEngine } from '../audio/soundEngine';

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
    <div className="fixed top-20 bottom-20 left-3 z-30 w-[370px] max-w-[calc(100vw-24px)] hud-panel rounded-2xl flex flex-col overflow-hidden pointer-events-auto">
      <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Truck className="w-4 h-4 text-[#ff9f43]" />
          <h2 className="font-display text-2xl tracking-wide text-[#fff3e0]">Midnight Supplier Van</h2>
        </div>
        <button type="button" onClick={() => setActiveDrawer(null)} className="p-1 text-zinc-400 hover:text-white cursor-pointer">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-4 flex-1 overflow-y-auto flex flex-col gap-3">
        <div className={`rounded-xl p-3 border ${van.isParked ? 'bg-[#ff9f43]/15 border-[#ff9f43]/50' : 'bg-white/5 border-white/10'}`}>
          <div className="text-[10px] font-mono uppercase text-zinc-300">
            {van.isParked ? 'PARKED AT ALLEY MOUTH — DEPARTS IN' : 'EN ROUTE — NEXT ARRIVAL'}
          </div>
          <div className="font-mono text-2xl font-bold text-[#ffbe76] tabular-nums mt-0.5">
            {mm}:{ss}
          </div>
          <div className="text-[11px] text-zinc-400 mt-1">
            {van.isParked
              ? 'Black-market spice vials and hammered relics open for trade.'
              : 'The van swings by every 6–8 minutes carrying rare ingredients and relics.'}
          </div>
        </div>

        {van.isParked && van.stock.length === 0 && (
          <div className="text-xs text-zinc-400 py-4 text-center">All black-market items & relics already acquired!</div>
        )}

        {van.stock.map((offer) => {
          const isIng = offer.kind === 'ingredient_unlock';
          const ing = isIng ? INGREDIENTS[offer.refId as IngredientId] : null;
          const relic = !isIng ? RELICS.find((r) => r.id === offer.refId) : null;
          const name = ing?.name ?? relic?.name ?? offer.refId;
          const desc = ing?.description ?? relic?.description ?? '';
          const canBuy = van.isParked && !offer.purchased && cash >= offer.cost;

          return (
            <div key={offer.id} className="rounded-xl bg-white/5 border border-white/10 p-3 flex flex-col gap-1.5">
              <div className="flex justify-between items-start">
                <div>
                  <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-[#a78bfa]/20 text-[#c4b5fd]">
                    {isIng ? 'BLACK-MARKET SPICE' : 'GOLDEN RELIC'}
                  </span>
                  <div className="text-sm font-semibold text-white mt-1">{name}</div>
                </div>
                <button
                  type="button"
                  disabled={!canBuy}
                  onClick={() => {
                    soundEngine.unlock();
                    if (buyVanOffer(offer.id)) soundEngine.playChime(true);
                  }}
                  className={`px-3 py-1.5 rounded-lg font-mono text-xs font-semibold ${
                    offer.purchased
                      ? 'bg-white/10 text-[#2ed573]'
                      : canBuy
                        ? 'bg-[#ff9f43] text-[#0c0c10] hover:bg-[#ffb56a] cursor-pointer'
                        : 'bg-white/10 text-zinc-500 cursor-not-allowed'
                  }`}
                >
                  {offer.purchased ? 'OWNED' : `¥${offer.cost}`}
                </button>
              </div>
              <div className="text-[11px] text-zinc-400">{desc}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
