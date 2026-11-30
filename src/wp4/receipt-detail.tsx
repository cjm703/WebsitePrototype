import { useId, useRef, useState, type FormEvent } from "react";
import { Coins, Undo2 } from "lucide-react";
import { receiptAdjustmentModes, type PurchaseReceipt, type ReceiptAdjustmentMode, type ReceiptLine } from "./campaign-model";
import { receiptAdjustmentLimit, receiptCredit, receiptLineStatus, summarizeReceipt } from "./receipt-adjustments";
import { id, type Campaign } from "./model";
import { useWP4Cloud } from "./cloud-context";
import { Action, ModalFrame, Panel, dateLabel, gold } from "./ui";

export function ReceiptStamps({ summary }: { summary: ReturnType<typeof summarizeReceipt> }) {
  if (!summary.refundStatus && !summary.hasReturns) return null;
  return <ul className="wp-receipt-stamps" aria-label="Receipt status">
    {summary.refundStatus && <li className="wp-receipt-stamp" data-ink="refund"><span aria-hidden="true"><Coins size={13}/></span>{summary.refundStatus}</li>}
    {summary.hasReturns && <li className="wp-receipt-stamp" data-ink="return"><span aria-hidden="true"><Undo2 size={13}/></span>Items returned</li>}
  </ul>;
}

export function ReceiptDetail({ receipt, campaign, isDM, showPayments, back, backLabel }: {
  campaign: Campaign; receipt: PurchaseReceipt; isDM: boolean; showPayments: boolean; back: () => void; backLabel: string;
}) {
  const [adjusting, setAdjusting] = useState<ReceiptLine | null>(null);
  const history = campaign.receiptAdjustments.filter(row => row.receiptId === receipt.id);
  const summary = summarizeReceipt(receipt, history);
  const entries = showPayments ? campaign.ledger.filter(row => row.receiptId === receipt.id && (row.characterId || "") === receipt.accountId) : [];
  return <>
    <Panel title="Checkout receipt" className="wp-receipt-leaf" actions={<Action secondary onClick={back}>{backLabel}</Action>}>
      <div className="wp-receipt-mark-line">
        <time className="wp-help" dateTime={receipt.purchasedAt}>{new Date(receipt.purchasedAt).toLocaleString()}</time>
        <ReceiptStamps summary={summary}/>
      </div>
      <dl className="wp-workspace-details wp-receipt-details">
        <dt>Received by</dt><dd>{receipt.recipientName}</dd>
        <dt>Paid from</dt><dd>{receipt.accountName}</dd>
        <dt>Total paid</dt><dd><strong>{gold(receipt.total)}</strong></dd>
        {history.length > 0 && <><dt>Refunded</dt><dd>{gold(summary.refunded)}</dd>
          <dt>Net paid</dt><dd><strong>{gold(receipt.total - summary.refunded)}</strong></dd></>}
      </dl>
      <div className="wp-table-scroll"><table className="wp-table" aria-label="Receipt items">
        <thead><tr><th scope="col">Item</th><th scope="col">Shop</th><th scope="col">Quantity</th>
          <th scope="col">Unit price</th><th scope="col">Subtotal</th></tr></thead>
        <tbody>{receipt.lines.map(row => {
          const status = receiptLineStatus(campaign, receipt, row);
          return <tr key={`${row.shopId}:${row.itemId}`}>
            <td>{row.itemName}{isDM && (status.maxReturn > 0 || status.maxRefund > 0) &&
              <div className="wp-receipt-item-action"><Action secondary aria-label={`Return or refund ${row.itemName}`}
                onClick={() => setAdjusting(row)}>Return or refund</Action></div>}</td>
            <td>{row.shopName}</td>
            <td>{row.quantity}{status.returned > 0 && <small>{status.returned} returned</small>}
              {status.refunded > 0 && <small>{status.refunded} refunded</small>}</td>
            <td>{gold(row.unitPrice)}</td><td>{gold(row.subtotal)}</td>
          </tr>;
        })}</tbody>
      </table></div>
      {entries.length > 0 && <details className="wp-receipt-ledger">
        <summary>Payment transactions</summary>
        <ul className="wp-workspace-card-list">{entries.map(entry => <li className="wp-history-entry" key={entry.id}>
          <div><strong>{entry.title}</strong><small>{dateLabel(entry.date)}{entry.category && ` · ${entry.category}`}</small>
            {entry.note && <p className="wp-preserve-text">{entry.note}</p>}</div>
          <strong className="wp-history-amount">{entry.amount > 0 ? "+" : ""}{gold(entry.amount)}</strong>
        </li>)}</ul>
      </details>}
    </Panel>
    {history.length > 0 && <Panel title="Returns and refunds">
      <ul className="wp-workspace-card-list">{history.map(row => {
        const item = receipt.lines.find(line => line.itemId === row.itemId && line.shopId === row.shopId);
        return <li className="wp-receipt-adjustment" key={row.id}><div>
          <strong>{row.quantity} × {item?.itemName ?? "Item"} · {row.mode}</strong>
          <small>{new Date(row.recordedAt).toLocaleString()}{item && ` · ${item.shopName}`}</small>
          {row.note && <p className="wp-preserve-text">{row.note}</p>}
        </div>{row.amount > 0 && <strong>+{gold(row.amount)}</strong>}</li>;
      })}</ul>
    </Panel>}
    {isDM && adjusting && <AdjustmentDialog campaign={campaign} receipt={receipt} line={adjusting} close={() => setAdjusting(null)}/>}
  </>;
}

function AdjustmentDialog({ campaign, receipt, line, close }: {
  campaign: Campaign; receipt: PurchaseReceipt; line: ReceiptLine; close: () => void;
}) {
  const { connection } = useWP4Cloud();
  const status = receiptLineStatus(campaign, receipt, line);
  const [mode, setMode] = useState<ReceiptAdjustmentMode>(() =>
    receiptAdjustmentModes.find(value => receiptAdjustmentLimit(status, value) > 0) ?? "Return and refund");
  const quantityHelp = useId();
  const [quantity, setQuantity] = useState("1");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const attempt = useRef<{ details: string; adjustmentId: string }>(null);
  const max = receiptAdjustmentLimit(status, mode);
  const count = Number(quantity);
  const credit = receiptCredit(line, status, mode, count);
  const valid = Number.isInteger(count) && count >= 1 && count <= max;
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!connection || busy || !valid) return;
    const note = String(new FormData(event.currentTarget).get("note") ?? "").trim();
    const details = JSON.stringify([mode, count, note]);
    if (attempt.current?.details !== details) attempt.current = { details, adjustmentId: id() };
    const { adjustmentId } = attempt.current;
    setBusy(true);
    setError("");
    try {
      await connection.command({ kind: "adjust-receipt", adjustment: { receiptId: receipt.id, itemId: line.itemId, shopId: line.shopId, quantity: count, mode, note, adjustmentId } });
      close();
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  };
  return <ModalFrame title="Return or refund" close={close}>
    <form onSubmit={submit}>
      <div className="wp-form-grid">
        <p className="wide wp-preserve-text"><strong>{line.itemName}</strong> · {line.shopName}</p>
        <label className="wp-field"><span>Action</span><select aria-label="Action" value={mode} onChange={event => {
          const next = event.target.value as ReceiptAdjustmentMode;
          setMode(next);
          setQuantity(String(Math.min(Math.max(1, count || 1), receiptAdjustmentLimit(status, next))));
          setError("");
        }}>{receiptAdjustmentModes.map(value => <option key={value} disabled={!receiptAdjustmentLimit(status, value)}>{value}</option>)}</select></label>
        <label className="wp-field"><span>Quantity</span><input type="number" aria-label="Quantity" aria-describedby={quantityHelp}
          value={quantity} min={1} max={max} required onChange={event => { setQuantity(event.target.value); setError(""); }}/>
          <small id={quantityHelp}>{max} available for this action</small></label>
        <p className="wp-help wide">{status.stockAvailable ? `${status.maxReturn} can be returned to ${line.shopName}.` : "The original stock listing is unavailable."}
          {mode !== "Return only" && valid && ` ${gold(credit)} goes back to ${receipt.accountName}.`}</p>
        <label className="wp-field wide"><span>Note (optional)</span><textarea aria-label="Note (optional)" name="note" maxLength={1000} rows={3}/></label>
        {error && <p className="wp-form-error wide" role="alert">{error}</p>}
      </div>
      <div className="wp-form-actions">
        <div className="wp-action-spacer"/>
        <Action secondary onClick={close}>Cancel</Action>
        <Action type="submit" disabled={busy || !valid}>{busy ? "Saving…" : `Record ${mode === "Refund only" ? "refund" : mode === "Return only" ? "return" : "return and refund"}`}</Action>
      </div>
    </form>
  </ModalFrame>;
}
