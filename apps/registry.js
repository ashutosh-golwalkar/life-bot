// Every app in Life Bot is listed here. To add one, create apps/<id>/index.js and import it below.
//
// An app module's default export:
//   id, name, desc, icon (svg string)
//   css?        path to its stylesheet, e.g. 'apps/spare/spare.css'
//   tabs?       [{ id, label, icon, primary? }]  bottom tab bar inside the app; first tab is the default
//   onlineCopy?()   true when the app keeps a copy of its data in the signed-in account
//   deleteOnline?() deletes that copy (called by Settings before the app's data is deleted)
//   views?      extra screens that aren't tabs: { viewId: tabIdToHighlight }. #/<app>/<view>/<arg> → ctx.route.arg
//   init(ctx)   load data; ctx = { store, toast, sheet, go, refresh, route, cloud, app(id) }
//   backup?     store keys also saved to the signed-in Google account (core/sync.js), e.g. ['data']
//   scene?()    pond on Home: { pads: [{ id, label, done }], streak, xpToday }; tapScene?(id) when a pad is tapped
//   word?()     word of the year, shown on Home
//   render(view, el, ctx)   draw a view into el (event handlers go on el.onclick / el.onsubmit / el.onchange)
//   actions?(view)          header buttons: [{ id, label, icon, onClick }]
//   summary?()              home card: { value, label, sub, note?, meter?, over?, quick?: [{ label, href }] }
//   importLegacy?(obj)      return true if it recognised and imported a backup from an older standalone app
//   shareable?  true if the app can share items with a team. It then uses ctx.cloud:
//               sharing(appId), putItem(appId, kind, id, data), removeItem(appId, kind, id),
//               items(appId, kind), memberName(uid), state, onChange(fn). The team owner picks which
//               apps are shared (team.scope), so a new app plugs into the same team automatically.
import spare from './spare/index.js';
import pokedex from './pokedex/index.js';
import content from './content/index.js';
import quest from './quest/index.js';
import year from './year/index.js';

export default [spare, pokedex, content, quest, year];
