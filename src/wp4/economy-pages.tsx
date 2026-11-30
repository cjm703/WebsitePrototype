import { useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router";
import { balance, recordGold, type LedgerEntry, type PurchaseReceipt, type ReceiptAdjustment } from "./campaign-model";
import { MANAGE_RECEIPTS, TREASURY } from "./navigation";
import { matchesReceipt, summarizeReceipt } from "./receipt-adjustments";
import { ReceiptDetail, ReceiptStamps } from "./receipt-detail";
import { Action, EditorDialog, EmptyState, Panel, dateLabel, gold, option, type PageProps } from "./ui";
import { FilterInput, choicesFrom, matchesSearch, type Role } from "./workspace";

export type CommerceProps = PageProps & Role & { commitCommerce?: PageProps["update"] };
const partyAccount = { id: "", name: "Party treasury" };
const goldAmount = { type: "number", min: 0.01, step: "0.01", required: true } as const;
type HistoryLine = { time: number; receipt: PurchaseReceipt } | { time: number; entry: LedgerEntry };

export function receiptPath(id: string, manage = false) {
  return `${manage ? MANAGE_RECEIPTS : TREASURY}?receipt=${encodeURIComponent(id)}`;
}

export function accountOptions({ campaign, isDM, profileId }: CommerceProps) {
  return [{ value: partyAccount.id, label: partyAccount.name }, ...choicesFrom(campaign.characters.filter(row => isDM || row.id === profileId))];
}

export function Treasury(props: CommerceProps) {
  const account = props.isDM ? partyAccount : props.campaign.characters.find(row => row.id === props.profileId);
  if (!account) return <EmptyState title="No account">Choose a player profile to view its history.</EmptyState>;
  return <TransactionHistory {...props} account={account}/>;
}

export function ManageReceipts(props: CommerceProps) {
  if (!props.isDM) return <EmptyState title="DM profile required">Use the DM profile to manage receipts.</EmptyState>;
  return <TransactionHistory {...props}/>;
}

function TransactionHistory({ campaign, update, commitCommerce, isDM, account }: CommerceProps & {
  account?: { id: string; name: string };
}) {
  const [params, setParams] = useSearchParams();
  const [recording, setRecording] = useState(false);
  const query = params.get("q") ?? "";
  const selected = params.get("receipt");
  const receipt = selected ? campaign.receipts.find(row => row.id === selected) : undefined;
  const heading = account ? "Transaction History" : "Purchase receipts";
  const cleanParams = () => {
    const next = new URLSearchParams();
    if (query) next.set("q", query);
    return next;
  };
  const back = () => setParams(cleanParams());
  if (receipt && account && isDM && receipt.accountId !== account.id) {
    const next = cleanParams();
    next.set("receipt", receipt.id);
    return <Navigate replace to={{ pathname: MANAGE_RECEIPTS, search: next.toString() }}/>;
  }
  if (selected) {
    const canView = receipt && (!account || receipt.accountId === account.id || (!isDM && receipt.characterId === account.id));
    return canView ? <ReceiptDetail key={receipt.id} receipt={receipt} campaign={campaign} update={commitCommerce ?? update}
      isDM={!!isDM} showPayments={!account || receipt.accountId === account.id} back={back}
      backLabel={account ? "Back to history" : "Back to receipts"}/> :
      <EmptyState title="Receipt unavailable" action={back} label={account ? "Back to history" : "Back to receipts"}>Choose a receipt from the list.</EmptyState>;
  }

  const entries = account ? campaign.ledger.filter(row => (row.characterId || "") === account.id) : [];
  const receipts = campaign.receipts.filter(row => !account || row.accountId === account.id);
  const entriesByReceipt = new Map<string, LedgerEntry[]>();
  const adjustmentsByReceipt = new Map<string, ReceiptAdjustment[]>();
  for (const entry of entries) {
    if (!entry.receiptId) continue;
    const previous = entriesByReceipt.get(entry.receiptId) ?? [];
    previous.push(entry);
    entriesByReceipt.set(entry.receiptId, previous);
  }
  for (const adjustment of campaign.receiptAdjustments) {
    const previous = adjustmentsByReceipt.get(adjustment.receiptId) ?? [];
    previous.push(adjustment);
    adjustmentsByReceipt.set(adjustment.receiptId, previous);
  }
  const belongsToReceipt = new Set(receipts.map(row => row.id));
  const matchesEntry = (entry: LedgerEntry) => matchesSearch(query, entry.title, entry.category, entry.note);
  const history: HistoryLine[] = [
    ...receipts.filter(row => matchesReceipt(row, query) || entriesByReceipt.get(row.id)?.some(matchesEntry))
      .map(receipt => ({ receipt, time: Date.parse(receipt.purchasedAt) })),
    ...entries.filter(row => (!row.receiptId || !belongsToReceipt.has(row.receiptId)) && matchesEntry(row))
      .map(entry => ({ entry, time: Date.parse(`${entry.date}T00:00:00`) || 0 })),
  ];
  history.sort((a, b) => b.time - a.time);

  return <>
    <Panel title={heading} actions={account && <div className="wp-treasury-account">
      <span>{account.name}</span><strong>{gold(balance(campaign, account.id))}</strong>
      {isDM && <Action secondary onClick={() => setRecording(true)}>Record gold</Action>}
    </div>}>
      <FilterInput label={account ? "Search transactions and receipts" : "Search receipts by character, shop, or item"} value={query} onChange={value => {
        setParams(value ? { q: value } : {}, { replace: true });
      }}/>
      {history.length ? <ul className="wp-workspace-card-list wp-transaction-history">{history.map(row => {
        if ("entry" in row) {
          const { entry } = row;
          return <li key={`entry-${entry.id}`} className="wp-history-entry">
            <div><strong>{entry.title}</strong><small>{dateLabel(entry.date)}{entry.category && ` · ${entry.category}`}</small>
              {entry.note && <p className="wp-preserve-text">{entry.note}</p>}</div>
            <strong className="wp-history-amount">{entry.amount > 0 ? "+" : ""}{gold(entry.amount)}</strong>
          </li>;
        }
        const receipt = row.receipt;
        const date = new Date(row.time).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
        const next = cleanParams();
        next.set("receipt", receipt.id);
        const items = [...new Set(receipt.lines.map(line => line.itemName))];
        const shops = [...new Set(receipt.lines.map(line => line.shopName))];
        const summary = summarizeReceipt(receipt, adjustmentsByReceipt.get(receipt.id) ?? []);
        const amount = Math.round((receipt.total - summary.refunded) * 100) / 100;
        return <li key={`receipt-${receipt.id}`}><Link className="wp-receipt-result wp-history-receipt" to={{ search: next.toString() }}>
          <div className="wp-receipt-result-heading">
            <strong>{shops.join(", ") || "Purchase"}</strong>
            <strong className="wp-history-amount">{amount > 0 ? "−" : ""}{gold(amount)}</strong>
          </div>
          <small>{date} · {account ? "Receipt" : `${receipt.recipientName} · ${receipt.accountName}`}</small>
          <span>{items.slice(0, 3).join(", ")}{items.length > 3 && ` + ${items.length - 3} more`}</span>
          <ReceiptStamps summary={summary}/>
        </Link></li>;
      })}</ul> : <p className="wp-help" role="status">{query.trim() ? (account ? "No matching transactions." : "No matching receipts.")
        : (account ? "No transactions yet." : "No receipts yet.")}</p>}
    </Panel>
    {account && isDM && recording && <RecordGoldDialog accountId={account.id} update={update} close={() => setRecording(false)}/>}
  </>;
}

export function RecordGoldDialog({ accountId, update, close }: {
  accountId: string; update: PageProps["update"]; close: () => void;
}) {
  return <EditorDialog title="Record gold" submitLabel="Record transaction" close={close} fields={[
    { key: "title", label: "Description", required: true },
    { key: "direction", label: "Type", type: "select", options: ["Income", "Expense"].map(option) },
    { key: "amount", label: "Gold", ...goldAmount },
    { key: "category", label: "Category", maxLength: 120 },
    { key: "note", label: "Notes", type: "textarea" },
  ]} save={value => update(state => recordGold(state, value.direction === "Expense" ? -value.amount : value.amount,
    value.title, value.category, value.note, accountId))}/>;
}
