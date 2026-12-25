import { useGameStore } from '../sim/store';
import { soundEngine } from '../audio/soundEngine';

/** Styled Thermal Kitchen Order Ticket sliding up on AFK return (>= 20s away) */
export function ThermalReceiptModal() {
  const receipt = useGameStore((s) => s.pendingReceipt);
  const collectAfkReceipt = useGameStore((s) => s.collectAfkReceipt);

  if (!receipt) return null;

  const mins = Math.floor(receipt.elapsedSec / 60);
  const secs = Math.floor(receipt.elapsedSec % 60);
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  const elapsedLabel = hours > 0 ? `${hours}h ${remMins}m` : `${remMins}m ${secs}s`;

  return (
    <div className="fixed inset-0 z-50 bg-black/62 flex items-center justify-center p-4 pointer-events-auto animate-backdrop-fade">
      <div className="relative w-[348px] max-w-full animate-slide-up-receipt">
        {/* Soft warm lantern glow behind the ticket */}
        <div
          aria-hidden="true"
          className="absolute -inset-4 rounded-3xl bg-[#ffb460]/12 blur-2xl pointer-events-none"
        />

        <div className="relative">
          <div className="receipt-edge-top" />
          <div className="receipt-paper px-6 py-5 flex flex-col gap-3 text-xs">
            <div className="text-center border-b-2 border-dashed border-[#8a7d6d]/55 pb-3 relative">
              <span
                aria-hidden="true"
                className="inline-flex items-center justify-center w-8 h-8 rounded-md bg-[#b9322c] text-[#faf3e6] font-serif text-base font-bold -rotate-6 mb-1.5 shadow-sm"
              >
                福
              </span>
              <div className="font-bold text-lg tracking-[0.2em] text-[#1c1614]">
                MIDNIGHT WOK
              </div>
              <div className="text-[11px] font-semibold tracking-wider text-[#5a4e42] mt-0.5">
                AFK KITCHEN SHIFT SUMMARY
              </div>
              <div className="text-[10px] text-[#6d6054] mt-0.5">
                {new Date(receipt.toTimestamp).toLocaleTimeString()}
                {receipt.cappedHours ? ' · 8H CAP' : ''}
              </div>
            </div>

            <div className="flex flex-col gap-1.5 tabular-nums border-b border-dashed border-[#8a7d6d]/55 pb-3 text-[#2a2320]">
              <div className="flex justify-between">
                <span className="text-[#5a4e42]">AWAY TIME</span>
                <span className="font-bold">{elapsedLabel}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5a4e42]">BOWLS SERVED</span>
                <span className="font-bold">{receipt.bowlsServed.toLocaleString()}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5a4e42]">STREET REP</span>
                <span className="font-bold">+{receipt.repGained.toFixed(1)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5a4e42]">WOK HEAT CHARGED</span>
                <span className="font-bold">+{receipt.wokHeatGained}</span>
              </div>
            </div>

            {(receipt.vipArrived || receipt.midnightVanArrived) && (
              <div className="text-[11px] border-b border-dashed border-[#8a7d6d]/55 pb-2.5 flex flex-col gap-1">
                {receipt.vipArrived && (
                  <div className="font-bold text-[#6b21a8]">★ VIP CRITIC WAITING AT GATE</div>
                )}
                {receipt.midnightVanArrived && (
                  <div className="font-bold text-[#9a3412]">★ MIDNIGHT SUPPLIER VAN PARKED</div>
                )}
              </div>
            )}

            <div className="flex justify-between items-baseline py-1 text-lg font-bold tabular-nums text-[#1c1614]">
              <span className="text-xs tracking-wider text-[#5a4e42]">TOTAL EARNED</span>
              <span>¥{receipt.cashEarned.toLocaleString()}</span>
            </div>

            <button
              type="button"
              onClick={() => {
                soundEngine.unlock();
                soundEngine.playReceiptTear();
                collectAfkReceipt();
              }}
              className="mt-1 w-full py-3 bg-[#b9322c] hover:bg-[#cc3e37] text-[#fdf8ee] font-mono font-bold tracking-wider uppercase text-xs rounded-lg shadow-[0_6px_16px_rgba(185,50,44,0.35)] cursor-pointer transition active:scale-[0.98]"
            >
              Tear & Collect ¥{receipt.cashEarned.toLocaleString()}
            </button>
          </div>
          <div className="receipt-edge-bottom" />
        </div>
      </div>
    </div>
  );
}
