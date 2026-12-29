// Local marks keep financial activity off third-party image servers.
const marks=new Map(Object.entries({
  zepto:['z','#6714c1'],amazon:['a','#202d40'],flipkart:['F','#1659c7'],
  blinkit:['bl','#f9d54c','#173521'],netflix:['N','#19191d','#ff525d'],
  'prime video':['pv','#006789'],jiohotstar:['J','#3927a2'],dramabox:['D','#ae2345'],
  swiggy:['S','#b54a03'],zomato:['Z','#c22940'],uber:['U','#15161a'],
  'google pay':['G','#2264b4'],paytm:['Pay','#035887'],'amazon pay':['a','#232f3e','#ffd17b'],
  'google play':['G','#126254'],bhim:['B','#175d43'],phonepe:['P','#5521ad']
}));
export default function MerchantMark({name='',pinned=false}){
  const key=String(name||'').trim().toLowerCase();
  const [initial,background,color='white']=marks.get(key)||[
    Array.from(key)[0]?.toUpperCase()||'?', ['#315878','#6a438b','#23645f','#85424f','#554b86'][(key.codePointAt(0)||0)%5]
  ];
  return <span className="merchant-mark" aria-hidden="true" style={{background,color}}>{initial}{pinned&&<i>★</i>}</span>;
}
