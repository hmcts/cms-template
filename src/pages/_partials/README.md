# XUI partial vendoring

These partials reproduce, hand-rolled, the chrome that `@hmcts-cft/cft-ui-component-lib@0.1.0-alpha.4` provides as nunjucks macros (`xui-header/macro.njk` and `footer/macro.njk`).

## Why hand-rolled, not the alpha package

`@hmcts-cft/cft-ui-component-lib` is currently consumed only on pcs-frontend's `origin/spike-xui-header-integration` branch. At time of scaffolding it had not yet been confirmed accessible from a freestanding repo's npm registry. Rather than block the scaffold on resolving registry credentials, we shipped a visually-similar placeholder that:

- Renders the four-item Manage Cases nav (Case list, Create case, Find case, Search) linking at `xuiBaseUri`.
- Surfaces the signed-in user's name and a sign-out link.
- Is styled via `src/main/assets/css/xui.scss` to approximate XUI's dark header band.

## Replacing with the published macros

When `@hmcts-cft/cft-ui-component-lib` reaches a stable version on a registry this repo can reach:

1. Add the dep to root `package.json`.
2. Delete `xui-header.njk` and `xui-footer.njk`.
3. In `src/main/pages/_layouts/xui.njk`, replace the `{% include %}` calls with:
   ```njk
   {% from "xui-header/macro.njk" import hmctsXuiHeader %}
   {% from "footer/macro.njk" import hmctsUiFooter %}
   {% block header %}{{ hmctsXuiHeader(headerModel) }}{% endblock %}
   {% block footer %}{{ hmctsUiFooter(footerModel) }}{% endblock %}
   ```
4. Make sure `headerModel` and `footerModel` come from `buildHeaderModel({ xuiBaseUrl, user })` / `buildFooterModel()` exported by the lib — replace `src/main/middleware/header-model.ts` accordingly.
5. Add `node_modules/@hmcts-cft/cft-ui-component-lib/dist/assets/**` to a vite-plugin-static-copy target so its CSS lands at `dist/assets/ui-component-lib.css`, then reference that file in `xui.njk`'s `<head>` block.

## Reference

- Spike branch: `git -C apps/pcs/pcs-frontend log origin/spike-xui-header-integration --oneline`
- Demo route: `src/main/routes/demo-xui.ts` (on the spike branch)
- Demo template: `src/main/views/demo-xui.njk` (on the spike branch)
