import { receiptAdjustmentModes, recordGold, type ReceiptAdjustment, type ReceiptAdjustmentMode, type ReceiptLine, type PurchaseReceipt } from "./campaign-model.ts";
import { id, type Campaign } from "./model.ts";

const cents = (gold: number) => Math.round(gold * 100);
const returnsStock = (mode: ReceiptAdjustmentMode) => mode !== "Refund only";
const refundsGold = (mode: ReceiptAdjustmentMode) => mode !== "Return only";
const matchesLine = (row: ReceiptAdjustment, receipt: PurchaseReceipt, line: ReceiptLine) =>
  row.receiptId === receipt.id && row.itemId === line.itemId && row.shopId === line.shopId;

export function summarizeReceipt(receipt: PurchaseReceipt, adjustments: ReceiptAdjustment[]) {
  const refundedCents = adjustments.reduce((sum, row) => sum + cents(row.amount), 0);
  return {
    refunded: refundedCents / 100,
    refundStatus: refundedCents === 0 ? undefined : refundedCents >= cents(receipt.total) ? "Fully refunded" as const : "Partially refunded" as const,
    hasReturns: adjustments.some(row => returnsStock(row.mode)),
  };
}

export function matchesReceipt(receipt: PurchaseReceipt, query: string) {
  const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const fields = [receipt.recipientName, receipt.accountName, ...receipt.lines.flatMap(row => [row.itemName, row.shopName])]
    .map(value => value.toLocaleLowerCase());
  return words.every(word => fields.some(value => value.includes(word)));
}

export function receiptLineStatus(campaign: Campaign, receipt: PurchaseReceipt, line: ReceiptLine) {
  const history = campaign.receiptAdjustments.filter(row => matchesLine(row, receipt, line));
  const returned = history.reduce((sum, row) => sum + (returnsStock(row.mode) ? row.quantity : 0), 0);
  const refunded = history.reduce((sum, row) => sum + (refundsGold(row.mode) ? row.quantity : 0), 0);
  const refundedCents = history.reduce((sum, row) => sum + cents(row.amount), 0);
  const item = campaign.items.find(row => row.id === line.itemId && row.shopId === line.shopId);
  const stock = !line.shopId || campaign.shops.some(shop => shop.id === line.shopId) ? item?.stock : undefined;
  const owned = campaign.holdings.filter(row => row.characterId === receipt.characterId && row.itemId === line.itemId)
    .reduce((sum, row) => sum + row.quantity, 0);
  return {
    returned, refunded, refundedCents, stockAvailable: stock !== undefined,
    maxReturn: stock === undefined ? 0 : Math.max(0, Math.min(owned, line.quantity - returned, 1000000 - stock)),
    maxRefund: cents(line.subtotal) > 0 ? Math.max(0, line.quantity - refunded) : 0,
  };
}

export function receiptAdjustmentLimit(status: ReturnType<typeof receiptLineStatus>, mode: ReceiptAdjustmentMode) {
  if (mode === "Refund only") return status.maxRefund;
  if (mode === "Return only") return status.maxReturn;
  return Math.min(status.maxReturn, status.maxRefund);
}

export function receiptCredit(line: ReceiptLine, status: ReturnType<typeof receiptLineStatus>, mode: ReceiptAdjustmentMode, quantity: number) {
  if (!refundsGold(mode) || !Number.isInteger(quantity) || quantity <= 0 || quantity > status.maxRefund) return 0;
  const total = cents(line.subtotal);
  const count = status.refunded + quantity;
  const whole = Math.floor(total / line.quantity);
  const remainder = total % line.quantity;
  const target = whole * count + Math.round(remainder * count / line.quantity);
  return Math.max(0, target - status.refundedCents) / 100;
}

export function adjustReceipt(campaign: Campaign, {
  receiptId, itemId, shopId, quantity, mode, note = "", adjustmentId = id(),
}: {
  receiptId: string; itemId: string; shopId: string; quantity: number; mode: ReceiptAdjustmentMode; note?: string; adjustmentId?: string;
}): Campaign {
  const receipt = campaign.receipts.find(row => row.id === receiptId);
  const line = receipt?.lines.find(row => row.itemId === itemId && row.shopId === shopId);
  if (!receipt || !line) throw new Error("This receipt item is unavailable.");
  if (campaign.receiptAdjustments.some(row => row.id === adjustmentId)) throw new Error("This adjustment has already been recorded.");
  if (!receiptAdjustmentModes.includes(mode) || !Number.isInteger(quantity) || quantity < 1 || note.length > 1000) {
    throw new Error("Choose an action and enter a valid quantity and note.");
  }
  const status = receiptLineStatus(campaign, receipt, line);
  const limit = receiptAdjustmentLimit(status, mode);
  if (quantity > limit) throw new Error(limit ? `Up to ${limit} can be recorded for this action.` : "This action is unavailable for the receipt item.");
  const amount = receiptCredit(line, status, mode, quantity);
  const priorCents = campaign.receiptAdjustments.filter(row => row.receiptId === receiptId)
    .reduce((sum, row) => sum + cents(row.amount), 0);
  if (cents(amount) + priorCents > cents(receipt.total)) throw new Error("This refund would exceed the original receipt total.");

  let next = campaign;
  if (returnsStock(mode)) {
    let remaining = quantity;
    const owned = campaign.holdings.filter(row => row.characterId === receipt.characterId && row.itemId === itemId)
      .sort((left, right) => Number(left.equipped) - Number(right.equipped));
    const used = new Map<string, number>();
    for (const row of owned) {
      const count = Math.min(remaining, row.quantity);
      used.set(row.id, count);
      remaining -= count;
      if (!remaining) break;
    }
    next = {
      ...next,
      items: next.items.map(row => row.id === itemId && row.shopId === shopId ? { ...row, stock: row.stock + quantity } : row),
      holdings: next.holdings.map(row => used.has(row.id) ? { ...row, quantity: row.quantity - used.get(row.id)! } : row).filter(row => row.quantity > 0),
    };
  }
  if (amount > 0) {
    next = recordGold(next, amount, `Refunded ${quantity} × ${line.itemName}`, "Refund", note, receipt.accountId, true);
    const [credit, ...earlier] = next.ledger;
    next = { ...next, ledger: [{ ...credit, receiptId }, ...earlier] };
  }
  const adjustment: ReceiptAdjustment = { id: adjustmentId, receiptId, itemId, shopId, quantity, mode, amount, recordedAt: new Date().toISOString(), note };
  return { ...next, receiptAdjustments: [adjustment, ...next.receiptAdjustments] };
}
