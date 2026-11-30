import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { balance, putRecord, recordGold, type Loan, type LoanOffer, type ReceiptAdjustment } from "./campaign-model";
import { id } from "./model";
import { matchesReceipt, summarizeReceipt } from "./receipt-adjustments";
import { ReceiptDetail, ReceiptStamps } from "./receipt-detail";
import { Action, EditorDialog, EmptyState, Metric, PageActions, Panel, SetupLink, dateLabel, gold, option, type PageProps } from "./ui";
import { FilterInput, FilterSelect, IndexButton, SubTabs, Workspace, choicesFrom, matchesSearch, type Role } from "./workspace";

export type CommerceProps = PageProps & Role & { commitCommerce?: PageProps["update"] };
const partyOption = { value: "", label: "Party treasury" };
const goldAmount = { type: "number", min: 0.01, step: "0.01", required: true } as const;
const treasuryPath = "/interface/commerce/treasury";
export const receiptPath = (id: string, accountId: string) => `${treasuryPath}?view=receipts&account=${encodeURIComponent(accountId)}&receipt=${encodeURIComponent(id)}`;

export function accountOptions({ campaign, isDM, profileId }: CommerceProps) {
  return [partyOption, ...choicesFrom(campaign.characters.filter(row => isDM || row.id === profileId))];
}

export function Treasury(props: CommerceProps) {
  const { campaign, update, profileId, isDM } = props;
  const [params, setParams] = useSearchParams();
  const [entry, setEntry] = useState(false);
  const [query, setQuery] = useState("");
  const receiptQuery = params.get("q") ?? "";
  const accounts = [
    ...accountOptions(props),
    ...(isDM ? campaign.archivedCharacters.map(row => ({ value: row.id, label: `${row.name} (archived)` })) : []),
  ];
  const requested = params.get("account");
  const validAccount = requested !== null && accounts.some(row => row.value === requested);
  const account = validAccount ? requested : isDM ? "" : profileId || "";
  const view = params.get("view") === "receipts" ? "Receipts" : "Transactions";
  const requestedReceipt = params.get("receipt");
  const accessible = campaign.receipts.filter(row => isDM || !row.accountId || row.characterId === profileId || row.accountId === profileId);
  const receiptById = new Map(accessible.map(row => [row.id, row]));
  const receipt = requestedReceipt ? receiptById.get(requestedReceipt) : undefined;
  const receipts = accessible.filter(row => (!validAccount || row.accountId === account) && matchesReceipt(row, receiptQuery));
  const adjustmentsByReceipt = new Map<string, ReceiptAdjustment[]>();
  if (view === "Receipts" && !requestedReceipt) {
    for (const entry of campaign.receiptAdjustments) {
      const rows = adjustmentsByReceipt.get(entry.receiptId) ?? [];
      rows.push(entry);
      adjustmentsByReceipt.set(entry.receiptId, rows);
    }
  }
  const entries = campaign.ledger.filter(row => (row.characterId || "") === account && matchesSearch(query, row.title, row.category, row.note));
  const switchView = (type: string, nextAccount = requested) => setParams(current => {
    const next = new URLSearchParams(current);
    next.delete("receipt");
    if (nextAccount === null) next.delete("account");
    else next.set("account", nextAccount);
    if (type === "Receipts") next.set("view", "receipts");
    else next.delete("view");
    return next;
  });
  const canRecord = isDM && (!account || campaign.characters.some(row => row.id === account));
  const findReceipts = (value: string) => setParams(current => {
    const next = new URLSearchParams(current);
    if (value) next.set("q", value);
    else next.delete("q");
    return next;
  }, { replace: true });
  if (params.get("tab") === "loans") return <Loans {...props}/>;
  return <Workspace sidebar={<Panel title="Accounts">
    <div className="wp-index-list">
      {view === "Receipts" && <IndexButton selected={!validAccount} onClick={() => switchView(view, null)}>All receipts</IndexButton>}
      {accounts.map(row => <IndexButton key={row.value} selected={(view === "Transactions" || validAccount) && row.value === account}
        onClick={() => switchView(view, row.value)} note={gold(balance(campaign, row.value))}>{row.label}</IndexButton>)}
    </div>
    <SetupLink to="/interface/commerce/loans">View loans</SetupLink>
  </Panel>}>
    <SubTabs label="Treasury tools" options={["Transactions", "Receipts"]} value={view} onChange={switchView}/>
    {view === "Receipts" ? requestedReceipt ?
      receipt ? <ReceiptDetail key={receipt.id} receipt={receipt} campaign={campaign} update={props.commitCommerce ?? update}
        isDM={!!isDM} back={() => switchView("Receipts")}/> :
        <EmptyState title="Receipt unavailable" action={() => switchView("Receipts", null)} label="Back to receipts">Choose a receipt from the list.</EmptyState>
      : <Panel title="Purchase receipts">
        <FilterInput label="Search receipts by character, shop, or item" value={receiptQuery} onChange={findReceipts}/>
        {receipts.length ? <ul className="wp-workspace-card-list">{receipts.map(row => {
          const next = new URLSearchParams(params);
          next.set("receipt", row.id);
          const items = [...new Set(row.lines.map(line => line.itemName))];
          return <li key={row.id}><Link className="wp-receipt-result" to={{ search: next.toString() }}>
            <div className="wp-receipt-result-heading">
              <strong>{row.recipientName} · {gold(row.total)}</strong>
              <ReceiptStamps summary={summarizeReceipt(row, adjustmentsByReceipt.get(row.id) ?? [])}/>
            </div>
            <small>{new Date(row.purchasedAt).toLocaleString()} · {row.accountName}</small>
            <span>{[...new Set(row.lines.map(line => line.shopName))].join(", ")}</span>
            <span>{items.slice(0, 3).join(", ")}{items.length > 3 && ` + ${items.length - 3} more`}</span>
          </Link></li>;
        })}</ul> : <p className="wp-help" role="status">{receiptQuery.trim() ? "No matching receipts." : "No receipts in this view."}</p>}
      </Panel> : <>
      <div className="wp-feature-metrics"><Metric label={accounts.find(row => row.value === account)?.label ?? "Balance"} value={gold(balance(campaign, account))}/></div>
      <Panel title="Transaction history" actions={canRecord && <Action onClick={() => setEntry(true)}>Record gold</Action>}>
        <FilterInput label="Search transactions" value={query} onChange={setQuery}/>
        {entries.length ? <div className="wp-table-scroll"><table className="wp-table">
          <thead><tr><th scope="col">Date</th><th scope="col">Transaction</th><th scope="col">Category</th><th scope="col">Gold</th></tr></thead>
          <tbody>{entries.map(row => <tr key={row.id}><td>{dateLabel(row.date)}</td><td>
            <strong>{row.title}</strong>{row.note && <small>{row.note}</small>}
            {row.receiptId && receiptById.has(row.receiptId) && <Link className="wp-inline-link" to={receiptPath(row.receiptId, account)}>View receipt</Link>}
          </td><td>{row.category}</td><td>{row.amount > 0 ? "+" : ""}{gold(row.amount)}</td></tr>)}</tbody>
        </table></div> : <p className="wp-help">{query ? "No matching transactions." : "No transactions in this account."}</p>}
      </Panel>
    </>}
    {entry && <EditorDialog title="Record gold" submitLabel="Record transaction" close={() => setEntry(false)} fields={[
      { key: "title", label: "Description", required: true },
      { key: "direction", label: "Type", type: "select", options: ["Income", "Expense"].map(option) },
      { key: "amount", label: "Gold", ...goldAmount },
      { key: "category", label: "Category", maxLength: 120 },
      { key: "note", label: "Notes", type: "textarea" },
    ]} save={value => update(state => recordGold(state, value.direction === "Expense" ? -value.amount : value.amount, value.title, value.category, value.note, account))}/>}
  </Workspace>;
}

function acceptLoan(state: PageProps["campaign"], offerId: string, profileId: string) {
  const offer = state.loanOffers.find(row => row.id === offerId && row.characterId === profileId);
  if (!offer) throw new Error("This offer is no longer available.");
  const remaining = Math.round((offer.amount + offer.fee) * 100) / 100;
  if (remaining > 1000000000) throw new Error("The total due is too large.");
  const next = recordGold(state, offer.amount, `Loan: ${offer.name}`.slice(0, 160), "Loan", "", offer.characterId);
  const loan: Loan = { id: id(), name: offer.name, direction: "Borrowed", principal: offer.amount, remaining, due: offer.due, note: offer.note, characterId: offer.characterId };
  return { ...next, loans: [...next.loans, loan], loanOffers: next.loanOffers.filter(row => row.id !== offer.id) };
}

export function Loans(props: CommerceProps) {
  const { campaign, update, profileId, isDM } = props;
  const [tab, setTab] = useState("Active loans");
  const [account, setAccount] = useState<string | null>(null);
  const [offer, setOffer] = useState<LoanOffer | "new" | null>(null);
  const [accepting, setAccepting] = useState<LoanOffer | null>(null);
  const [loanOpen, setLoanOpen] = useState(false);
  const [payment, setPayment] = useState<Loan | null>(null);
  const accounts = accountOptions(props);
  const selectedAccount = account ?? (isDM ? "" : profileId || "");
  const loans = campaign.loans.filter(row => (row.characterId || "") === selectedAccount);
  const offers = campaign.loanOffers.filter(row => isDM || row.characterId === profileId);
  const active = tab === "Active loans";
  return <>
    <SubTabs label="Loan tools" options={["Active loans", "Loan offers"]} value={tab} onChange={setTab}/>
    {active ? <>
      <PageActions><FilterSelect label="Account" value={selectedAccount} options={accounts} onChange={setAccount}/>
        {isDM && <Action onClick={() => setLoanOpen(true)}>New loan</Action>}
      </PageActions>
      <div className="wp-feature-metrics">
        <Metric label="Balance" value={gold(balance(campaign, selectedAccount))}/>
        <Metric label="Gold owed" value={gold(loans.filter(row => row.direction === "Borrowed").reduce((sum, row) => sum + row.remaining, 0))}/>
        <Metric label="Gold lent out" value={gold(loans.filter(row => row.direction === "Lent").reduce((sum, row) => sum + row.remaining, 0))}/>
      </div>
      {loans.length ? <div className="wp-cards">{loans.map(row => <Panel key={row.id} title={row.name}>
        <p className="wp-help">{row.remaining === 0 ? "Settled" : row.direction} · {dateLabel(row.due)}</p>
        <dl className="wp-workspace-details"><dt>Principal</dt><dd>{gold(row.principal)}</dd><dt>Remaining</dt><dd>{gold(row.remaining)}</dd></dl>
        <p className="wp-preserve-text">{row.note}</p>
        <Action secondary disabled={!row.remaining} onClick={() => setPayment(row)}>{row.direction === "Borrowed" ? "Record repayment" : "Collect payment"}</Action>
      </Panel>)}</div> : <EmptyState title="No loans in this account">Loans and repayments appear here.</EmptyState>}
    </> : <>
      {isDM && <PageActions><Action disabled={!campaign.characters.length} onClick={() => setOffer("new")}>New loan offer</Action></PageActions>}
      {offers.length ? <div className="wp-cards">{offers.map(row => <Panel key={row.id} title={row.name}>
        <p className="wp-help">{campaign.characters.find(character => character.id === row.characterId)?.name} · {dateLabel(row.due)}</p>
        <dl className="wp-workspace-details"><dt>Advance</dt><dd>{gold(row.amount)}</dd><dt>Fee</dt><dd>{gold(row.fee)}</dd><dt>Total due</dt><dd>{gold(row.amount + row.fee)}</dd></dl>
        <p className="wp-preserve-text">{row.note}</p>
        {isDM ? <Action secondary onClick={() => setOffer(row)}>Edit offer</Action> : <Action onClick={() => setAccepting(row)}>Accept offer</Action>}
      </Panel>)}</div> : <EmptyState title="No loan offers">New offers appear here when the DM creates them.</EmptyState>}
    </>}
    {loanOpen && <EditorDialog title="New loan" submitLabel="Record loan" close={() => setLoanOpen(false)} fields={[
      { key: "name", label: "Person or group", required: true },
      { key: "direction", label: "Direction", type: "select", options: ["Borrowed", "Lent"].map(option) },
      { key: "principal", label: "Gold", ...goldAmount },
      { key: "due", label: "Due date", type: "date" },
      { key: "note", label: "Terms and notes", type: "textarea" },
    ]} save={value => update(state => {
      const next = recordGold(state, value.direction === "Borrowed" ? value.principal : -value.principal, value.name, "Loan", value.note, selectedAccount);
      return { ...next, loans: [...next.loans, { ...value, id: id(), remaining: value.principal, characterId: selectedAccount } as Loan] };
    })}/>}
    {offer && <EditorDialog title={offer === "new" ? "New loan offer" : "Edit loan offer"} close={() => setOffer(null)} record={offer === "new" ? {} : offer} fields={[
      { key: "name", label: "Offer name", required: true },
      { key: "characterId", label: "Character", type: "select", options: choicesFrom(campaign.characters), required: true },
      { key: "amount", label: "Advance", ...goldAmount },
      { key: "fee", label: "Fee", type: "number", min: 0, step: "0.01" },
      { key: "due", label: "Due date", type: "date" },
      { key: "note", label: "Terms and notes", type: "textarea" },
    ]} save={value => update(state => {
      if (!state.characters.some(row => row.id === value.characterId)) throw new Error("Choose an available character.");
      if (value.amount + value.fee > 1000000000) throw new Error("The total due is too large.");
      const row = { ...value, id: offer === "new" ? id() : offer.id } as LoanOffer;
      return { ...state, loanOffers: putRecord(state.loanOffers, row) };
    })} remove={offer === "new" ? undefined : () => update(state => ({ ...state, loanOffers: state.loanOffers.filter(row => row.id !== offer.id) }))}/>}
    {accepting && <EditorDialog title="Accept loan offer" fields={[]} submitLabel="Accept loan" close={() => setAccepting(null)} save={() => {
      update(state => acceptLoan(state, accepting.id, profileId || ""));
      setAccount(profileId || "");
      setTab("Active loans");
    }}><p className="wp-preserve-text wide">Receive {gold(accepting.amount)}. Total to repay {gold(accepting.amount + accepting.fee)}.</p></EditorDialog>}
    {payment && <EditorDialog title={payment.direction === "Borrowed" ? "Repay loan" : "Collect loan payment"} submitLabel="Record payment" close={() => setPayment(null)} fields={[
      { key: "amount", label: "Gold", ...goldAmount, max: payment.remaining, default: payment.remaining },
    ]} save={value => update(state => {
      const current = state.loans.find(row => row.id === payment.id);
      if (!current || value.amount > current.remaining) throw new Error("The payment exceeds the remaining loan.");
      const next = recordGold(state, current.direction === "Borrowed" ? -value.amount : value.amount, `Loan payment: ${current.name}`.slice(0, 160), "Loan", "", current.characterId);
      return { ...next, loans: putRecord(next.loans, { ...current, remaining: Math.round((current.remaining - value.amount) * 100) / 100 }) };
    })}/>}
  </>;
}
