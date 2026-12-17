# MeshRare 桌子定制器

在 [GitHub Pages](https://zyyerin.github.io/table-configurator/) 调整桌子尺寸和材质，或用中文描述想法。界面用 React、Three.js 和 Zustand 实时显示模型与估价。

## 本地开发

使用 Node.js 24。运行以下命令安装依赖，在项目根目录创建本地配置文件。已有配置时保留原文件。

```sh
npm ci
cp -n .env.example .env.local
```

在忽略提交的 `.env.local` 中设置 `ZHIPU_API_KEY`，然后运行 `npm run dev`。修改配置后重启服务。不要把密钥放入 `VITE_*`、前端代码或 Pages 构建。没有密钥时仍可手动设置桌子参数。

在本地 `.env.local` 中添加 `ZHIPU_MODEL=glm-5.3-flash` 可试用 GLM-5.3-Flash。它使用低思考强度，最多输出 1,024 个 Token（含思考），会消耗资源包或账户余额。删除这一行或设为 `glm-4.7-flash` 可切回免费模型。线上函数独立读取 Netlify 的配置，本地选择不会改变线上模型。

```sh
npm test
npm run typecheck
npm run lint
npm run build
npm run preview
```

## AI 试用与预算

- 每个浏览器累计 10 次成功的 AI 交互，提问和调整均计入。手动操作、切换预设、失败请求不扣次数，过载重试也只计一次。刷新、清空对话、跨月均不重置。未登录时通过浏览器随机标识区分访客，清除站点数据、无痕窗口或更换设备可获得新标识。
- 在服务端设置 `ZHIPU_TRIAL_PASSWORD`。第 11 次起输入共享密码后继续发送，在同一浏览器当月免重复输入。北京时间下月 1 日零点或更换密码后需重新验证。连续输错 5 次暂停验证 10 分钟。未设置密码时无法解锁。客户端只保存匿名标识，密码不发送给智谱。
- 每个部署环境的月度模型预算为 20 元，包含密码解锁用户。请求前按输入上界和 1,024 个输出 Token 预留，按返回的用量与智谱标价保守结算（输入 0.8、输出 2.8 元/百万 Token，忽略缓存和资源包优惠）。超时等用量不明时保留预占额。预算不足时切到免费模型。此预算从启用时开始计算，不包括其他应用或云服务开销，智谱调价后需更新 `server/trial.ts`。
- 本地开发和预览把数据存储到 `.netlify/meshrare-trial.sqlite`。线上使用 Netlify Blobs 的强一致性读取和条件写入。两处独立计数，不要删除存储。服务端只保存标识摘要、次数、解锁凭证摘要、失败记录和每月费用，不保存密码原文或聊天内容。无法访问计数存储时暂停 AI 请求。

## 请求流程

- 本机开发和预览使用 Vite 中间件。线上前端调用独立的 [Netlify 项目](https://app.netlify.com/projects/meshrare-table-zyyerin) 的 `/api/table-design`。两者共用 `server/design.ts`。
- 发送时会把本次描述、最近三轮成功对话和当前桌子参数提交给智谱。只有服务端能选择模型。默认使用 [免费](https://docs.bigmodel.cn/cn/guide/start/pricing) 的 GLM-4.7-Flash，备用模型为 GLM-4-Flash-250414。启用 GLM-5.3-Flash 时，备用模型为 GLM-4.7-Flash。仅在智谱返回模型过载（429 / 1305）时重试一次。
- 服务端请求 JSON 格式的说明和参数改动。前后端共用 `src/types.ts` 校验材质、颜色和滑块取值。调用失败、返回值无效或等待期间手动修改参数时，保留设计及输入，允许重试。
- 线上函数允许来源 `https://zyyerin.github.io`，按 IP 和域名限制每分钟 20 次请求。来源限制用于浏览器跨域访问，不能代替用户身份验证。

## 发布和换密钥

1. 在 Netlify 的 `meshrare-table-zyyerin` 项目中设置生产环境变量 `ZHIPU_API_KEY`，以及单独生成的 `ZHIPU_TRIAL_PASSWORD`，仅供服务端使用。需要启用付费模型时再设置 `ZHIPU_MODEL`。密钥可在[智谱控制台](https://bigmodel.cn/usercenter/proj-mgmt/apikeys)管理。
2. 在仓库根目录执行以下命令发布后端。只上传 `netlify/static` 和打包后的函数。每次改动服务端、共享参数或生产密钥后都需重新部署函数。

```sh
netlify deploy --no-build --prod --site meshrare-table-zyyerin
```

3. 将前端更改推送到 `main`，由 GitHub Actions 构建并发布 `dist`。如果更换函数域名，同步修改 `src/services/zhipuApi.ts`。
4. 在正式页面输入“改成蓝色塑料，长 150 厘米”，再发送“再加长 10 厘米”，检查材质、160 厘米的桌长和估价。换密钥后确认其他项目不再依赖旧密钥，再在控制台停用旧密钥。
