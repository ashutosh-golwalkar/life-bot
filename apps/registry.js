// Every app in Life Bot is listed here. To add one, create apps/<id>/index.js and import it below.
//
// An app module's default export:
//   id, name, desc, icon (svg string)
//   css?        path to its stylesheet, e.g. 'apps/spare/spare.css'
//   tabs?       [{ id, label, icon, primary? }]  bottom tab bar inside the app; first tab is the default
//   init(ctx)   load data; ctx = { store, toast, sheet, go, refresh, route }
//   render(view, el, ctx)   draw a view into el (event handlers go on el.onclick / el.onsubmit / el.onchange)
//   actions?(view)          header buttons: [{ id, label, icon, onClick }]
//   summary?()              home card: { value, label, sub, note?, meter?, over?, quick?: [{ label, href }] }
//   importLegacy?(obj)      return true if it recognised and imported a backup from an older standalone app
import spare from './spare/index.js';

export default [spare];
