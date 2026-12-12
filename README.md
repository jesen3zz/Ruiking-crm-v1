<div align="center">
  <img src="./frontend/public/ruiking-logo.png" alt="RUIKINGCRM系统" width="120" />
  <h1>RUIKINGCRM系统</h1>
  <p>面向外贸团队的客户关系与订单协作管理系统</p>
</div>

---

## 项目简介

**RUIKINGCRM系统** 是面向外贸业务团队打造的客户关系与订单管理系统，涵盖客户与线索管理、多供应商产品库、选品报价、形式发票 (PI)、生产采购跟单、正式商业发票与箱单、待办任务及实时消息提醒等核心模块。

- **项目仓库**：[https://github.com/jesen3zz/Ruiking-crm-v1](https://github.com/jesen3zz/Ruiking-crm-v1)
- **维护者**：[jesen3zz](https://github.com/jesen3zz)

---

## 基于什么项目改造（开源说明）

本项目基于开源项目 **[idurar/idurar-erp-crm](https://github.com/idurar/idurar-erp-crm)**（Node.js + Express + MongoDB + React + Ant Design 架构底座）进行深度二次开发与外贸业务重构。

在保留原有前后端基础框架、JWT 认证与 Mongoose 数据层底座的基础上，结合实际外贸团队协作需求，重点改造与新增了以下能力：

- **多角色权限与数据归属隔离**：由原单管理员模式扩展为 `owner`（外贸经理）、`sales`（普通业务员）、`merchandiser`（跟单/采购）三角色协作，支持按业务员归属隔离、筛选与指派。
- **外贸单证与订单流转重构**：新增多供应商产品库、选品报价、形式发票 (PI) 升版与定金确认机制（导出全额版 / 仅定金版 → 确认收定金后自动推单至跟单端 → 完工催尾款 → 生成最终商业发票与箱单 → 发货完结）。
- **客户跟进进度看板**：新增按客户维度的 PI 跟进进度与客户跟进抽屉，支持一站式记录跟进、编辑升版、收款确认与单证导出。
- **跟单工作台与状态联动**：为跟单账号定制专属工作台首页与 KPI 概览，支持自产生产 / 外购备货状态流转、新推单橙色高亮与 PI 改单红色变更提醒。
- **我的待办与经理指派任务**：新增任务指派、转派、进度汇报与溯源时间轴，联动操作审计日志。
- **SSE 实时推送与消息铃铛**：接入服务端推送（SSE），同事操作后秒级弹窗提醒，核心列表与菜单角标自动静默刷新。
- **多收款银行账户 & 166 种实时汇率**：系统设置可维护多个不同币种收款账户并印入单证底部；接入免费实时汇率服务，报价/PI 自动带入对人民币参考汇率。
- **品牌定制、主题切换与单证导出增强**：支持白天 / 暗黑主题切换、自定义公司中英文名与上传 Logo；所有 PDF / Excel 导出文件自动嵌入真实公司 Logo，并针对 Windows 环境优化 Chromium PDF 渲染与产品图片压缩缓存。

---

## 核心功能一览

| 模块 | 核心能力 |
| --- | --- |
| 客户与线索 | 业务员归属隔离、外贸经理全局筛选与指派、客户 PI 跟进进度与跟进抽屉 |
| 产品与供应商 | 产品多供应商成本与报价管理、图片前端压缩与后端哈希去重强缓存 |
| 选品报价 & PI | 166 种实时汇率、多收款银行账户、PI 升版、全额版/仅定金版 PDF & Excel 导出 |
| 跟单工作台 | 跟单端专属首页与 KPI、自产/外购备货管理、新推单/改单高亮提醒 |
| 发票与箱单 | 完工催尾款、生成正式商业发票与箱单（PDF/Excel 均嵌入公司真实 Logo） |
| 我的待办 | 经理指派/编辑/转派任务、业务系统待办聚合、全链路时间轴与操作日志 |
| 实时提醒与设置 | SSE 秒级通知与消息铃铛、白天/暗黑主题、自定义品牌名与 Logo、多银行账户 |

---

## 技术栈

- **前端**：React 19、TypeScript、Vite、Ant Design 6、Redux Toolkit、React Router 6、Recharts
- **后端**：Node.js、TypeScript、Express 5、Mongoose 8、JWT、ExcelJS、Chromium 无头 PDF 导出
- **数据库**：MongoDB 8

---

## 目录结构

```text
Ruiking-crm-v1/
├── backend/       # Express + TypeScript 后端服务（默认端口 8888）
├── frontend/      # React + Vite + Ant Design 前端应用（默认端口 3000）
├── doc/           # 基础架构与开发参考文档
└── README.md      # 项目说明文档
```

---

## 本地启动指南

### 1. 环境准备

- Node.js >= 20（已验证环境：Node v24）
- MongoDB >= 7（默认监听 `127.0.0.1:27017`）
- 本机安装 Chrome 或 Edge 浏览器（用于后端 PDF 单证渲染）

### 2. 克隆代码

```bash
git clone https://github.com/jesen3zz/Ruiking-crm-v1.git
cd Ruiking-crm-v1
```

### 3. 配置后端环境变量

在 `backend/` 目录下创建 `.env.local`（可参考 `backend/.env`）：

```env
PORT=8888
DATABASE=mongodb://127.0.0.1:27017/ruiking_crm
JWT_SECRET=your_jwt_secret
```

### 4. 安装依赖并启动服务

**后端（端口 8888）：**

```bash
cd backend
npm install
npm run dev
```

**前端（端口 3000）：**

```bash
cd frontend
npm install
npm run dev
```

启动完成后浏览器访问：`http://localhost:3000`

---

## 角色权限说明

| 角色 | 标识 | 说明 |
| --- | --- | --- |
| 外贸经理 | `owner` | 全局数据查看、按业务员筛选与指派客户/任务、系统设置与员工管理 |
| 业务员 | `sales` | 管理本人归属的客户、线索、报价单、PI 与正式发票，处理分配的待办任务 |
| 跟单 / 采购 | `merchandiser` | 默认进入跟单工作台，处理确认定金后的生产/采购备货任务与改单提醒 |

---

## 开源协议与致谢

- 感谢开源项目 [idurar/idurar-erp-crm](https://github.com/idurar/idurar-erp-crm) 提供的初始架构底座。
- 本项目沿用 GNU Affero General Public License v3.0（AGPL-3.0）开源协议，详见 [LICENSE](./LICENSE)。
