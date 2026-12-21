import {upiPackage,upiApps} from './upi.js';
import {receipt,isShopping,stores} from './commerce.js';

export const amazonPackage='in.amazon.mShop.android.shopping';
export const directSources=new Map([
  ['com.zeptoconsumerapp','Zepto'],
  ['com.flipkart.android','Flipkart'],
  ['com.grofers.customerapp','Blinkit'],
  ['in.swiggy.android.instamart','Instamart'],
  ['com.bigbasket.mobileapp','BigBasket'],
  ['com.myntra.android','Myntra'],
  ['com.meesho.supply','Meesho'],
  ['com.netflix.mediaclient','Netflix'],
  ['in.startv.hotstar','JioHotstar'],
  ['com.amazon.avod.thirdpartyclient','Prime Video'],
  ['com.storymatrix.drama','DramaBox'],
  ['com.zyhwplatform.shortplay','FlickReels'],
  ['in.mohalla.quicktv','QuickTV'],
  ['com.vlv.aravali.reels','Kuku TV'],
  ['com.changdu.mobovideo','MoboReels'],
  ['com.dramawave.app','DramaWave'],
  ['com.newleaf.app.android.victor','ReelShort'],
  ['live.shorttv.apps','ShortMax'],
  ['com.newreading.goodreels','GoodShort'],
  ['com.radio.pocketfm','Pocket FM'],
  ['com.vlv.aravali','Kuku FM'],
  ['com.spotify.music','Spotify'],
  ['com.sonyliv','SonyLIV'],
  ['com.graymatrix.did','ZEE5'],
  ['com.audible.application','Audible'],
  ['com.google.android.apps.subscriptions.red','Google One'],
  ['com.google.android.youtube','YouTube Premium'],
  ['com.disney.disneyplus','Disney Plus'],
]);
const infrastructure=new Map([['com.android.vending','Google Play'],['com.google.android.apps.messaging','Google Messages'],['com.samsung.android.messaging','Samsung Messages']]);
export const subscriptionSources=['Amazon Prime',...[...directSources.values()].filter(name=>!isShopping(name))];
export const allSources=[...upiApps,...stores,...subscriptionSources,...infrastructure.values()];
export function sourceName(item){
  const pkg=item.package;
  const expected=upiPackage(pkg)||directSources.get(pkg)||infrastructure.get(pkg);
  if(pkg===amazonPackage&&['Amazon','Amazon Prime'].includes(item.channel))return item.channel;
  if(item.channel&&item.channel!==expected)return null;
  return expected||null;
}
export function sourceType(name){
  if(isShopping(name))return 'Shopping';
  if(subscriptionSources.includes(name)||name==='Google Play')return 'Subscriptions';
  return upiApps.includes(name)?'Payments':'Messages';
}
export function providerEvent(item){
  const name=sourceName(item);
  if(!name||!['Shopping','Subscriptions'].includes(sourceType(name)))return null;
  const text=[item.title,item.text].filter(Boolean).join('\n');
  if(name==='Google Play')return receipt(text,item.postedAt,name);
  // Trust the opted-in source for attribution. A product title can mention
  // another service. Keep receipts as evidence, never create payment rows.
  const event=receipt(text,item.postedAt,name,name);
  if(!event)return null;
  if(!isShopping(name)&&event.status==='Observed'&&!event.ref)event.status='Notice';
  return event;
}
