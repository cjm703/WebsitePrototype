import assert from "node:assert/strict";
import { createServer } from "vite";

const vite=await createServer({configFile:false,envFile:false,root:process.cwd(),appType:"custom",server:{middlewareMode:true},optimizeDeps:{noDiscovery:true,include:[]}});
try {
  const base=await vite.ssrLoadModule("/src/wp4/model.ts");
  const rules=await vite.ssrLoadModule("/src/wp4/campaign-model.ts");
  const wiki=await vite.ssrLoadModule("/src/wp4/wiki-blocks.ts");
  const revisions=await vite.ssrLoadModule("/src/wp4/wiki-persistence.ts");
  const diagram=await vite.ssrLoadModule("/src/wp4/node-tree-layout.ts");
  const treeEditor=await vite.ssrLoadModule("/src/wp4/node-tree-management.ts");
  const adjustments=await vite.ssrLoadModule("/src/wp4/receipt-adjustments.ts");
  let campaign=base.newCampaign();
  for(const[key,value]of Object.entries(rules.newExtras()))if(Array.isArray(value))assert.deepEqual(campaign[key],[],`${key} must start empty`);
  const legacy=structuredClone(campaign);for(const key of Object.keys(rules.newExtras()))delete legacy[key];
  delete legacy.archivedCharacters;
  delete legacy.wikiVersions;
  assert.deepEqual(base.parseCampaign(legacy),campaign,"Older WP4 backups must gain empty new sections");
  assert.throws(()=>base.parseCampaign({...campaign,items:[{id:"bad",name:"Invalid"}]}),/invalid items/);
  assert.throws(()=>base.parseCampaign({...campaign,map:{title:"",notes:"",imageUrl:"javascript:alert(1)"}}),/invalid map/);
  assert.throws(()=>base.parseCampaign({...campaign,mapFog:[{id:"fog",mapId:"",name:"Test",left:80,right:25,top:10,bottom:20}]}),/invalid mapFog/);
  const character={...base.newCharacter(),name:"Test character"};campaign.characters.push(character);
  const item=(id,name,price,stock)=>({id,name,category:"Material",rarity:"Common",description:"",price,weight:1,stock,damage:"",armor:0,shopId:""});
  campaign.items.push(item("iron","Test iron",10,5),item("blade","Test blade",25,0));
  campaign=rules.recordGold(campaign,100,"Starting gold","Starting funds");
  const original=JSON.stringify(campaign);
  let purchased=rules.purchase(campaign,character.id,"iron",3);
  assert.equal(rules.balance(purchased),70);assert.equal(purchased.items[0].stock,2);assert.equal(purchased.holdings[0].quantity,3);
  assert.equal(JSON.stringify(campaign),original,"Transactions must not mutate their inputs");
  for(const action of [()=>rules.purchase(campaign,"missing","iron",1),()=>rules.purchase(campaign,character.id,"iron",6),()=>rules.purchase(campaign,character.id,"iron",0),()=>rules.recordGold(campaign,-101,"Overspend","Test")])assert.throws(action);
  const funded=rules.recordGold(campaign,25,"Personal funds","Starting funds","",character.id);
  const beforeCart=JSON.stringify(funded);
  assert.throws(()=>rules.purchaseCart(funded,character.id,"",{iron:1,blade:1},character.id),/quantity/);
  assert.equal(JSON.stringify(funded),beforeCart,"A later cart failure must leave every line and both accounts unchanged");
  const checkedOut=rules.purchaseCart(funded,character.id,"",{iron:2},character.id);
  assert.equal(rules.balance(checkedOut),100);
  assert.equal(rules.balance(checkedOut,character.id),5);
  const market={...campaign,shops:[{id:"stall",name:"Test shop",location:"",keeper:"",description:"",status:"Open"}],
    items:[campaign.items[0],{...campaign.items[1],shopId:"stall",stock:2}]};
  const order=[{shopId:"",itemId:"iron",quantity:1},{shopId:"stall",itemId:"blade",quantity:2}];
  const orderResult=rules.purchaseOrder(market,character.id,order);
  assert.equal(rules.balance(orderResult),40);
  assert.deepEqual(orderResult.items.map(row=>row.stock),[4,0]);
  const receipt=orderResult.receipts[0];
  assert.equal(receipt.total,60);
  assert.equal(receipt.recipientName,character.name);
  assert.equal(receipt.accountName,"Party treasury");
  for(const query of ["TEST CHARACTER","party treasury","Test shop","test blade","treasury blade","  test   shop  "])
    assert(adjustments.matchesReceipt(receipt,query),`Find receipt by "${query}"`);
  assert(!adjustments.matchesReceipt(receipt,"missing supply"));
  assert.deepEqual(receipt.lines.map(row=>[row.shopName,row.quantity,row.subtotal]),[["General stock",1,10],["Test shop",2,50]]);
  assert.equal(orderResult.ledger.filter(row=>row.receiptId===receipt.id).length,2);
  assert.deepEqual(base.parseCampaign(JSON.parse(JSON.stringify(orderResult))).receipts,[receipt]);
  const closed={...market,shops:[{...market.shops[0],status:"Closed"}]};
  const beforeOrder=JSON.stringify(closed);
  assert.throws(()=>rules.purchaseOrder(closed,character.id,order),/closed/);
  assert.equal(JSON.stringify(closed),beforeOrder);
  const override={...closed,shops:[{...closed.shops[0],playerAccess:[{characterId:character.id,status:"Open"}]}]};
  assert.equal(rules.purchaseOrder(override,character.id,order).receipts[0].total,60);
  const blocked={...market,shops:[{...market.shops[0],playerAccess:[{characterId:character.id,status:"Closed"}]}]};
  assert.throws(()=>rules.purchase(blocked,character.id,"blade",1),/closed/);
  const free={...market,items:[...market.items,item("sample","Sample",0,1)]};
  const sampleOrder=rules.purchaseOrder(free,character.id,[{shopId:"",itemId:"sample",quantity:1}]);
  assert.equal(sampleOrder.receipts[0].total,0);
  assert.deepEqual(sampleOrder.ledger,free.ledger);
  const freeReturn=adjustments.adjustReceipt(sampleOrder,{receiptId:sampleOrder.receipts[0].id,itemId:"sample",shopId:"",quantity:1,mode:"Return only"});
  assert.deepEqual(freeReturn.ledger,sampleOrder.ledger);
  assert.deepEqual(adjustments.summarizeReceipt(sampleOrder.receipts[0],freeReturn.receiptAdjustments),
    {refunded:0,refundStatus:undefined,hasReturns:true});
  assert.equal(freeReturn.items.find(row=>row.id==="sample").stock,1);
  assert.equal(freeReturn.holdings.some(row=>row.itemId==="sample"),false);

  const partial={receiptId:receipt.id,itemId:"blade",shopId:"stall",quantity:1,mode:"Return and refund",adjustmentId:"blade-return"};
  const closedOrder={...orderResult,shops:closed.shops};
  const beforeReturn=structuredClone(closedOrder);
  const afterReturn=adjustments.adjustReceipt(closedOrder,partial);
  assert.deepEqual(closedOrder,beforeReturn);
  assert.deepEqual(afterReturn.receipts,[receipt]);
  assert.deepEqual(afterReturn.items.map(row=>row.stock),[4,1]);
  assert.equal(afterReturn.holdings.find(row=>row.itemId==="blade").quantity,1);
  assert.equal(rules.balance(afterReturn),65);
  assert.equal(afterReturn.ledger[0].receiptId,receipt.id);
  assert.equal(afterReturn.ledger[0].category,"Refund");
  assert.deepEqual(adjustments.summarizeReceipt(receipt,afterReturn.receiptAdjustments),
    {refunded:25,refundStatus:"Partially refunded",hasReturns:true});
  assert.throws(()=>adjustments.adjustReceipt(afterReturn,partial),/already been recorded/);
  assert.throws(()=>adjustments.adjustReceipt(afterReturn,{...partial,quantity:2,adjustmentId:"too-many"}),/Up to 1/);
  const missingListing={...afterReturn,items:afterReturn.items.map(row=>row.id==="blade"?{...row,shopId:""}:row)};
  assert.throws(()=>adjustments.adjustReceipt(missingListing,{...partial,adjustmentId:"moved"}),/unavailable/);
  const onlyRefund=adjustments.adjustReceipt(missingListing,{...partial,mode:"Refund only",adjustmentId:"remaining-credit"});
  assert.deepEqual(onlyRefund.holdings,missingListing.holdings);
  assert.deepEqual(onlyRefund.items,missingListing.items);
  assert.equal(rules.balance(onlyRefund),90);
  assert.throws(()=>adjustments.adjustReceipt(onlyRefund,{...partial,mode:"Refund only",adjustmentId:"no-balance"}),/unavailable/);

  const payer={...base.newCharacter(),name:"Test payer"};
  const fractionalShop={...market,characters:[character,payer],items:[{...item("fraction","Fractional item",0.333,3),shopId:"stall"}]};
  const fractionalOrder=rules.purchaseOrder(rules.recordGold(fractionalShop,10,"Starting gold","Test","",payer.id),
    character.id,[{shopId:"stall",itemId:"fraction",quantity:3}],payer.id);
  const fractionalReceipt=fractionalOrder.receipts[0];
  const [holding]=fractionalOrder.holdings;
  const fractionalRequest={receiptId:fractionalReceipt.id,itemId:"fraction",shopId:"stall",quantity:1};
  let adjusted=adjustments.adjustReceipt({...fractionalOrder,characters:[character],archivedCharacters:[payer],
    holdings:[{...holding,quantity:1,equipped:true},{...holding,id:"extra-quantity",quantity:2}]},
    {...fractionalRequest,mode:"Return only"});
  assert.deepEqual(adjusted.holdings.map(row=>[row.quantity,row.equipped]),[[1,true],[1,false]]);
  assert.equal(rules.balance(adjusted,payer.id),9);
  assert.deepEqual(adjusted.ledger,fractionalOrder.ledger);
  for(const [mode,expectedCredit] of [["Refund only",0.33],["Return and refund",0.34],["Return and refund",0.33]]){
    adjusted=adjustments.adjustReceipt(adjusted,{...fractionalRequest,mode,note:"Test adjustment"});
    assert.equal(adjusted.receiptAdjustments[0].amount,expectedCredit);
    assert.equal(adjusted.ledger[0].characterId,payer.id);
  }
  assert.equal(rules.balance(adjusted,payer.id),10);
  assert.equal(rules.balance(adjusted,character.id),0);
  assert.equal(adjusted.items[0].stock,3);
  assert.equal(adjusted.holdings.length,0);
  assert.deepEqual(adjustments.summarizeReceipt(fractionalReceipt,adjusted.receiptAdjustments),
    {refunded:1,refundStatus:"Fully refunded",hasReturns:true});
  assert.deepEqual(base.parseCampaign(JSON.parse(JSON.stringify(adjusted))),adjusted);
  purchased.recipes.push({id:"recipe",name:"Test recipe",description:"",outputId:"blade",quantity:1,gold:2,ingredients:[{itemId:"iron",quantity:1},{itemId:"iron",quantity:1}]});
  const crafted=rules.craft(purchased,character.id,"recipe");
  assert.equal(rules.balance(crafted),68);assert.equal(crafted.holdings.find(h=>h.itemId==="iron").quantity,1);assert.equal(crafted.holdings.find(h=>h.itemId==="blade").quantity,1);
  assert.throws(()=>rules.craft(crafted,character.id,"recipe"),/Not enough/);
  assert.equal(crafted.holdings.find(h=>h.itemId==="iron").quantity,1);
  const before=JSON.stringify(crafted);assert.throws(()=>rules.purchase(crafted,character.id,"iron",100));assert.equal(JSON.stringify(crafted),before);
  crafted.abilities.push({id:"ability",name:"Test ability",kind:"Ability",cost:"1 action",range:"Self",description:""});
  crafted.talents.push({id:"first",name:"First talent",tree:"Test tree",description:"",cost:1,prerequisiteId:"",abilityId:""},{id:"second",name:"Second talent",tree:"Test tree",description:"",cost:2,prerequisiteId:"first",abilityId:"ability"});
  crafted.training.push({id:"training",characterId:character.id,points:3});
  assert.throws(()=>rules.unlockTalent(crafted,character.id,"second"),/prerequisite/);
  let trained=rules.unlockTalent(crafted,character.id,"first");trained=rules.unlockTalent(trained,character.id,"second");
  assert.equal(trained.training[0].points,0);assert.equal(trained.assignments[0].recordId,"ability");assert.equal(trained.unlocks.length,2);
  assert.throws(()=>rules.unlockTalent(trained,character.id,"first"),/already unlocked/);
  assert.deepEqual(base.parseCampaign(JSON.parse(JSON.stringify(trained))),trained);
  const restricted={...crafted,treeAccess:[{id:"access",tree:"Test tree",scope:"Selected characters",characterIds:[]}]};
  assert.throws(()=>rules.unlockTalent(restricted,character.id,"first"),/not assigned/);
  const branch={...trained,treeAccess:[{...restricted.treeAccess[0],characterIds:[character.id]}],
    talents:[...trained.talents,{...trained.talents[0],id:"branch",cost:0,prerequisiteIds:["first","second"],prerequisiteMode:"All"}]};
  assert.equal(diagram.layoutTree(branch.talents).edges.length,3);
  assert.equal(rules.talentStatus(branch.talents[2],{points:0,unlocked:new Set(["first"])}),"Prerequisite needed");
  assert.equal(rules.talentStatus({...branch.talents[2],prerequisiteMode:"Any"},{points:0,unlocked:new Set(["first"])}),"Available");
  assert.equal(rules.unlockTalent(branch,character.id,"branch").unlocks.length,3);

  let edited=treeEditor.createTree(branch,"Draft tree");
  assert.equal(rules.treeIsAssigned(edited,"Draft tree",character.id),false);
  edited=treeEditor.renameTree(edited,"Draft tree","Cross tree");
  edited=treeEditor.saveTreeNode(edited,{...branch.talents[0],id:"cross",tree:"Cross tree",name:"Cross prerequisite",cost:0});
  const reward={...branch.abilities[0],id:"reward",name:"Second reward"};
  edited={...edited,abilities:[...edited.abilities,reward]};
  const enriched={...branch.talents[2],prerequisiteIds:["first","cross"],prerequisiteMode:"Any",cardIds:["ability",reward.id,"ability"],
    shrouded:true,hint:"Look to the north",shape:"Star",color:"#51634a"};
  edited=treeEditor.saveTreeNode(edited,enriched);
  assert.throws(()=>treeEditor.saveTreeNode(edited,{...branch.talents[0],prerequisiteIds:["branch"]}),/loop/);
  assert.throws(()=>treeEditor.saveTreeNode(edited,{...enriched,cardIds:["ability",reward.id,"missing"]}),/library/);
  const storedPosition={x:26.5,y:49};
  edited=treeEditor.moveTreeNode(edited,"branch",storedPosition);
  edited=treeEditor.toggleNodeLink(edited,"second","branch");
  const positionEdit={kind:"position",tree:"Test tree",nodeId:"branch",after:storedPosition};
  const oldPosition=treeEditor.undoTreeLayoutEdit(edited,positionEdit);
  assert.equal(oldPosition.talents.find(row=>row.id==="branch").position,undefined);
  assert.deepEqual(oldPosition.nodeLinks,edited.nodeLinks);
  assert.equal(treeEditor.undoTreeLayoutEdit(oldPosition,positionEdit),oldPosition);
  const removedLink=edited.nodeLinks[0];
  const withoutLink=treeEditor.undoTreeLayoutEdit(edited,{kind:"link",tree:"Test tree",link:removedLink,removedIndex:-1});
  assert.deepEqual(withoutLink.nodeLinks,[]);
  assert.deepEqual(withoutLink.talents,edited.talents);
  assert.deepEqual(treeEditor.undoTreeLayoutEdit(withoutLink,{kind:"link",tree:"Test tree",link:removedLink,removedIndex:0}),edited);
  const placed=diagram.layoutTree(edited.talents.filter(row=>row.tree==="Test tree"),edited.nodeLinks);
  assert.deepEqual(placed.positions.find(row=>row.node.id==="branch").node.position,storedPosition);
  const point=placed.positions.find(row=>row.node.id==="branch");
  assert.deepEqual(diagram.treePosition(point.x,point.y,placed.width,placed.height),storedPosition);
  assert.equal(placed.edges.filter(row=>row.visual).length,1);
  const withoutVisualNeighbor={...edited,unlocks:edited.unlocks.filter(row=>row.talentId!=="second")};
  assert.equal(rules.talentLabel(enriched,rules.characterTraining(edited,character.id).unlocked),"Unknown node");
  const rewarded=rules.unlockTalent(withoutVisualNeighbor,character.id,"branch");
  assert.equal(rules.talentLabel(enriched,rules.characterTraining(rewarded,character.id).unlocked),enriched.name);
  assert.deepEqual(rewarded.assignments.map(row=>row.recordId),["ability",reward.id]);
  assert.throws(()=>treeEditor.deleteTree(rewarded,"Cross tree"),/prerequisite references/);
  assert.throws(()=>treeEditor.deleteNode(rewarded,enriched),/unlocked/);
  const renamed=treeEditor.renameTree(rewarded,"Test tree","Learning tree");
  assert(rules.treeIsAssigned(renamed,"Learning tree",character.id));
  assert.deepEqual(renamed.unlocks,rewarded.unlocks);
  const copied=treeEditor.copyTree(renamed,"Learning tree","New tree copy");
  const branchCopy=copied.talents.find(row=>row.tree==="New tree copy"&&row.id!=="branch"&&row.shrouded);
  assert.equal(rules.talentPrerequisites(branchCopy)[1],"cross");
  assert.notEqual(rules.talentPrerequisites(branchCopy)[0],"first");
  assert(copied.nodeLinks.some(row=>row.toId===branchCopy.id&&row.fromId!=="second"));
  assert(!rules.treeIsAssigned(copied,"New tree copy",character.id));
  assert.deepEqual(branchCopy.position,storedPosition);
  assert.deepEqual(base.parseCampaign(JSON.parse(JSON.stringify(copied))).nodeLinks,copied.nodeLinks);
  trained.lore.push({id:"article",title:"Test article",category:"Lore",body:"# Overview\n\nTest content."});
  assert.deepEqual(wiki.articleBlocks(trained.lore[0]).map(row=>row.type),["heading","text"]);
  const blocks=[...wiki.articleBlocks(trained.lore[0]),{...wiki.newWikiBlock("facts","facts"),facts:[{id:"field",label:"Name",value:"Test"}]}];
  const structuredArticle={...trained.lore[0],blocks,body:wiki.wikiPlainBody(blocks)};
  assert.deepEqual(base.parseCampaign({...trained,lore:[structuredArticle]}).lore[0],structuredArticle);
  assert.throws(()=>base.parseCampaign({...trained,lore:[{...structuredArticle,blocks:[blocks[0],blocks[0]]}]}),/not a valid WP4/);
  const bucket=new Map();
  const storage={getItem:key=>bucket.get(key)??null,setItem:(key,value)=>bucket.set(key,value)};
  const draft={...structuredArticle,title:"Draft changes"};
  revisions.saveWikiDraft(storage,draft);
  assert.deepEqual(revisions.loadWikiDraft(storage,draft.id,trained.lore),draft);
  const newArticleDraft={...revisions.emptyArticle(),title:"Untitled lore"};
  const mainPageDraft={...revisions.emptyArticle(),title:"Campaign welcome"};
  revisions.saveWikiDraft(storage,newArticleDraft);
  revisions.saveWikiDraft(storage,mainPageDraft,{mainPage:true});
  assert.deepEqual(revisions.loadWikiDraft(storage,"",trained.lore),newArticleDraft);
  assert.deepEqual(revisions.loadWikiDraft(storage,"",trained.lore,true),mainPageDraft);
  let published=revisions.publishWikiArticle(trained,draft);
  assert.equal(published.wikiVersions[0].article.title,"Test article");
  assert.equal(revisions.loadWikiDraft(storage,draft.id,published.lore),undefined);
  published=revisions.publishWikiArticle(published,published.wikiVersions[0].article);
  assert.equal(published.lore[0].title,"Test article");
  assert.equal(published.wikiVersions[0].article.title,"Draft changes");
  assert.deepEqual(base.parseCampaign(JSON.parse(JSON.stringify(published))).wikiVersions,published.wikiVersions);
  const mainPageBackup={...published,wikiMainPageId:structuredArticle.id,dmProfileSubtitle:"Campaign narrator",
    characters:[{...character,profileSubtitle:"Traveling scholar"}]};
  const restored=base.parseCampaign(JSON.parse(JSON.stringify(mainPageBackup)));
  assert.equal(restored.wikiMainPageId,structuredArticle.id);
  assert.equal(base.profileSubtitle(restored,"dm"),"Campaign narrator");
  assert.equal(base.profileSubtitle(restored,character.id),"Traveling scholar");
  assert.equal(base.profileSubtitle(trained,"dm"),"Campaign setup and player management");
  assert.throws(()=>base.parseCampaign({...mainPageBackup,wikiMainPageId:"missing"}),/not a valid WP4/);
  assert.throws(()=>base.parseCampaign({...mainPageBackup,dmProfileSubtitle:42}),/not a valid WP4/);
  assert.throws(()=>base.parseCampaign({...mainPageBackup,characters:[{...character,profileSubtitle:"a".repeat(base.PROFILE_SUBTITLE_LIMIT+1)}]}),/not a valid WP4/);
  const armored=rules.grantItem(trained,character.id,"blade",1);
  armored.items=armored.items.map(item=>item.id==="blade"?{...item,armor:2}:item);
  armored.holdings=armored.holdings.map(h=>h.itemId==="blade"?{...h,equipped:true}:h);
  assert.equal(rules.armorClass(armored,character),character.armor+2);
  assert.throws(()=>rules.grantItem(trained,character.id,"blade",1000001),/quantities/);
  const timed={...trained,assignments:[...trained.assignments,{id:"timed",kind:"effect",recordId:"effect",characterId:character.id,remainingTurns:2}]};
  const nextTurn=rules.endEffectTurn(timed,character.id);
  assert.equal(nextTurn.assignments.find(row=>row.id==="timed").remainingTurns,1);
  assert.deepEqual(rules.endEffectTurn(nextTurn,character.id).assignments,trained.assignments);
  assert.doesNotThrow(()=>base.parseCampaign({...trained,archivedCharacters:[{...character,id:"retired-character"}]}));
  assert.throws(()=>base.parseCampaign({...trained,archivedCharacters:[character]}),/not a valid WP4/);

  const {renderPage}=await vite.ssrLoadModule("/utils/wp4-render-fixture.tsx");
  const originalError=console.error;console.error=(...args)=>{if(!String(args[0]).includes("useLayoutEffect does nothing on the server"))originalError(...args);};
  const routes={
    "interface/personal-files":"Character Sheet",
    "interface/personal-files/progression":"Node progression",
    "interface/personal-files/inventory":"Full Inventory",
    "interface/personal-files/cards":"Node Trees",
    "interface/personal-files/information":"Information folders",
    "interface/inet-search":"World Info",
    "interface/search-results?q=Test":"Wiki articles",
    "interface/inet-news":"Search news",
    "interface/inet-page/article":"Article contents",
    "interface/wiki-editor/article":"Live article canvas",
    "interface/combat":"Table log",
    "interface/combat/music":"Playlist",
    "interface/commerce":"Shop Directory",
    "interface/commerce/treasury":"Transaction History",
    "interface/commerce/treasury?view=receipts":"Transaction History",
    "interface/intelli-maps":"Reset view",
    "interface/dm-area":"Administration",
    "interface/dm-area/players":"Archived profiles",
    "interface/dm-area/receipts":"Purchase receipts",
    "interface/dm-area/status":"Browser storage",
    "interface/dm-area/library":"Status effects",
    "interface/dm-area/cards":"New card",
    "interface/dm-area/images":"Image library",
    "interface/dm-area/nodes":"Manage trees",
    "interface/dm-area/information":"Shared campaign files",
    "interface/dm-area/news":"New notice",
    "interface/dm-area/tags":"New tag",
    "interface/dm-area/wiki":"Link graph",
    "interface/dm-area/customization":"Edit DM display settings",
    "interface/dm-area/calendar":"Print month",
    "interface/dm-area/arcade":"Open Arcade",
    "interface/cases":"New case",
    "interface/game":"Rune memory",
    "interface/calendar":"Print month",
    "interface/campaign-timeline":"New event",
  };
  try {
    for(const [route, expected] of Object.entries(routes)){
      const html=renderPage(trained,route);
      assert(html.includes(expected),`Route ${route} must render ${expected}`);
      assert(!html.includes("Page not found"),`Route ${route} must resolve`);
    }
    const viewer={profileId:character.id};
    let finance=rules.recordGold({...afterReturn,characters:[character,payer]},20,"Own cash deposit","Starting funds","",character.id);
    finance=rules.recordGold(finance,20,"Another account deposit","Starting funds","",payer.id);
    finance=rules.purchaseOrder(finance,character.id,[{shopId:"",itemId:"iron",quantity:1}],character.id,"personal-receipt");
    const treasury="interface/commerce/treasury";
    const personalHistory=renderPage(finance,`${treasury}?view=receipts&account=${payer.id}`,viewer);
    assert(personalHistory.includes("Own cash deposit"));
    assert(personalHistory.includes("receipt=personal-receipt"));
    for (const other of ["Another account deposit","Party treasury",`receipt=${receipt.id}`,"All receipts"]) {
      assert(!personalHistory.includes(other),`Personal Treasury must omit ${other}`);
    }
    const personalReceipt=renderPage(finance,`${treasury}?receipt=personal-receipt`,viewer);
    assert(personalReceipt.includes("Payment transactions"));
    assert(!personalReceipt.includes("Return or refund"));
    const receivedReceipt=renderPage(finance,`${treasury}?receipt=${receipt.id}`,viewer);
    assert(receivedReceipt.includes("Checkout receipt"));
    assert(!receivedReceipt.includes("Payment transactions"),"The recipient can open the receipt for a party purchase");
    const unauthorized=renderPage(finance,`${treasury}?receipt=${receipt.id}`,{profileId:payer.id});
    assert(unauthorized.includes("Receipt unavailable"));
    const dmTreasury=renderPage(finance,treasury);
    assert(dmTreasury.includes("Party treasury"));
    assert(!dmTreasury.includes("Own cash deposit")&&!dmTreasury.includes("personal-receipt"));
    const dmReceipts=renderPage(finance,"interface/dm-area/receipts");
    assert(dmReceipts.includes("receipt=personal-receipt")&&dmReceipts.includes(`receipt=${receipt.id}`));
    assert(renderPage(finance,"interface/dm-area/receipts",viewer).includes("DM profile required"));
  } finally { console.error=originalError; }
  console.log(`WP4 campaign checks passed: empty defaults, old backups, atomic checkout, item returns and partial refunds, material consumption, timed effects, node editing and progression, and ${Object.keys(routes).length} rendered routes.`);
}finally{await vite.close();}
