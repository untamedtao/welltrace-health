# 衡迹 WellTrace

隐私优先的轻量个人健康管理网页。记录饮食、训练、睡眠、体测，查看趋势与周报，生成只读分享链接。

**纯静态、零后端、零外部依赖、数据只存本地浏览器。**

## 功能
- 四类健康记录（饮食/训练/睡眠/体测），可增删改
- 每日汇总与营养核算（缺失不按 0 计）
- 目标达成配色（达标/留意/偏离/未评价，继承原需求口径）
- SVG 趋势图（体重/体脂/热量/睡眠，7/30/全部）
- 规则生成的周报与建议
- 多档案隔离（一家人各用各的）
- 只读分享码（脱敏、可撤销）
- 数据导出/导入备份
- 响应式（桌面 + 手机）

## 本地运行
```bash
# 任意静态服务器，例如
npx serve .
# 或 Python
python -m http.server 8848
```
打开 http://localhost:8848

## 测试
```bash
node --test tests/core.test.js
```

## 部署
- 托管：GitHub Pages（免费、自带 HTTPS）
- 流水线：`.github/workflows/deploy.yml`
  - push/PR 到 main → 跑测试
  - push 到 main → 测试通过后部署到 Pages
- 自定义域名：在仓库 Settings → Pages 配置，并添加 CNAME

## 目录
```
index.html          入口
css/style.css       样式（响应式）
js/core.js          纯计算逻辑（可测试）
js/store.js         localStorage 数据层
js/app.js           UI 与路由
tests/core.test.js  单元测试
docs/               需求与设计文档
```

## 隐私与安全
- 所有数据存 localStorage，不上传服务器
- 无第三方脚本、字体、追踪
- 用户输入渲染时统一转义（防 XSS）
- 分享码仅含脱敏汇总，不含原始明细

## 运维
见 `docs/03-运维手册.md`。
