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
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4 pointer-events-auto">
      <div className="w-[330px] animate-slide-up-receipt">
        <div className="receipt-edge-top" />
        <div className="receipt-paper px-6 py-5 flex flex-col gap-2.5 text-xs">
          <div className="text-center border-b border-dashed border-zinc-400 pb-2.5">
            <div className="font-bold text-base tracking-widest">MIDNIGHT WOK</div>
            <div className="text-[10px] text-zinc-600">AFK KITCHEN SHIFT SUMMARY</div>
            <div className="text-[9px] text-zinc-500 mt-0.5">
              {new Date(receipt.toTimestamp).toLocaleTimeString()}
              {receipt.cappedHours ? ' · 8H CAP' : ''}
            </div>
          </div>

          <div className="flex flex-col gap-1.5 tabular-nums border-b border-dashed border-zinc-400 pb-3">
            <div className="flex justify-between">
              <span>AWAY TIME</span>
              <span className="font-bold">{elapsedLabel}</span>
            </div>
            <div className="flex justify-between">
              <span>BOWLS SERVED</span>
              <span className="font-bold">{receipt.bowlsServed.toLocaleString()}</span>
            </div>
            <div className="flex justify-between">
              <span>STREET REP</span>
              <span className="font-bold">+{receipt.repGained.toFixed(1)}</span>
            </div>
            <div className="flex justify-between">
              <span>WOK HEAT CHARGED</span>
              <span className="font-bold">+{receipt.wokHeatGained}</span>
            </div>
          </div>

          {(receipt.vipArrived || receipt.midnightVanArrived) && (
            <div className="text-[10px] border-b border-dashed border-zinc-400 pb-2.5 flex flex-col gap-1">
              {receipt.vipArrived && <div className="font-bold text-purple-800">★ VIP CRITIC WAITING AT GATE</div>}
              {receipt.midnightVanArrived && <div className="font-bold text-amber-800">★ MIDNIGHT SUPPLIER VAN PARKED</div>}
            </div>
          )}

          <div className="flex justify-between items-baseline py-1 text-base font-bold tabular-nums">
            <span>TOTAL EARNED</span>
            <span>¥{receipt.cashEarned.toLocaleString()}</span>
          </div>

          <button
            type="button"
            onClick={() => {
              soundEngine.unlock();
              soundEngine.playReceiptTear();
              collectAfkReceipt();
            }}
            className="mt-1 w-full py-2.5 bg-[#1a1917] hover:bg-[#33312d] text-[#f7f3e8] font-mono font-bold tracking-wider uppercase text-xs rounded-sm cursor-pointer transition"
          >
            Tear & Collect ¥{receipt.cashEarned.toLocaleString()}
          </button>
        </div>
        <div className="receipt-edge-bottom" />
      </div>
    </div>
  );
}
