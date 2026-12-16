# MeshRare 桌子定制器

在 [GitHub Pages](https://zyyerin.github.io/table-configurator/) 调整桌子尺寸和材质，或用中文描述想法。界面用 React、Three.js 和 Zustand 实时显示模型与估价。

## 本地开发

使用 Node.js 24。运行以下命令安装依赖，在项目根目录创建本地配置文件。已有配置时保留原文件。

```sh
npm ci
cp -n .env.example .env.local
```

在忽略提交的 `.env.local` 中设置 `ZHIPU_API_KEY`，然后运行 `npm run dev`。修改密钥后重启服务。不要把密钥放入 `VITE_*`、前端代码或 Pages 构建。没有密钥时仍可手动设置桌子参数。

```sh
npm test
npm run typecheck
npm run lint
npm run build
npm run preview
```

## 请求流程

- 本机开发和预览使用 Vite 中间件。线上前端调用独立的 [Netlify 项目](https://app.netlify.com/projects/meshrare-table-zyyerin) 的 `/api/table-design`。两者共用 `server/design.ts`。
- 发送时会把本次描述、最近三轮成功对话和当前桌子参数提交给智谱。优先使用 GLM-4.7-Flash。仅在智谱返回模型过载（429 / 1305）时用 GLM-4-Flash-250414 重试一次。[两款模型均列为免费](https://docs.bigmodel.cn/cn/guide/start/pricing)。
- 服务端请求 JSON 格式的说明和参数改动。前后端共用 `src/types.ts` 校验材质、颜色和滑块取值。调用失败、返回值无效或等待期间手动修改参数时，保留设计及输入，允许重试。
- 线上函数允许来源 `https://zyyerin.github.io`，按 IP 和域名限制每分钟 20 次请求。来源限制用于浏览器跨域访问，不能代替用户身份验证。

## 发布和换密钥

1. 在 Netlify 的 `meshrare-table-zyyerin` 项目中设置生产环境变量 `ZHIPU_API_KEY`，仅供服务端使用。密钥可在[智谱控制台](https://bigmodel.cn/usercenter/proj-mgmt/apikeys)管理。
2. 在仓库根目录执行以下命令发布后端。只上传 `netlify/static` 和打包后的函数。每次改动服务端、共享参数或生产密钥后都需重新部署函数。

```sh
netlify deploy --no-build --prod --site meshrare-table-zyyerin
```

3. 将前端更改推送到 `main`，由 GitHub Actions 构建并发布 `dist`。如果更换函数域名，同步修改 `src/services/zhipuApi.ts`。
4. 在正式页面输入“改成蓝色塑料，长 150 厘米”，再发送“再加长 10 厘米”，检查材质、160 厘米的桌长和估价。换密钥后确认其他项目不再依赖旧密钥，再在控制台停用旧密钥。
