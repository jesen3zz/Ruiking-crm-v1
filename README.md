<div align="center">
  <img src="./frontend/public/ruiking-logo.png" alt="RUIKINGCRM系统" width="120" />
  <h1>RUIKINGCRM系统</h1>
  <p>面向外贸团队的客户关系与订单协作管理系统</p>
</div>

---

## 项目简介

**RUIKINGCRM系统** 是一套基于 Node.js + Express + MongoDB + React + Ant Design 构建的外贸业务管理系统，覆盖客户线索、多供应商产品库、选品报价、形式发票 (PI)、生产采购跟单、商业发票与箱单、待办任务及实时消息提醒等核心业务场景。

- **仓库地址**：[https://github.com/jesen3zz/Ruiking-crm-v1](https://github.com/jesen3zz/Ruiking-crm-v1)
- **作者 / 维护者**：[jesen3zz](https://github.com/jesen3zz)

---

## 核心功能

- **客户与线索管理**：支持按业务员归属隔离（普通业务员仅查看本人客户/线索/单据，外贸经理可全局查看、筛选与指派），内置按客户维度的 PI 跟进进度看板与跟进抽屉。
- **产品与多供应商管理**：支持产品图片前端压缩、后端去重缓存，支持维护多供应商报价与采购成本。
- **选品报价 & 形式发票 (PI)**：
  - 支持 166 种币种实时汇率自动换算与多收款银行账户选择；
  - 支持 PI 升版、导出「全额版 / 仅定金版」PDF 与 Excel（自动嵌入真实公司 Logo 与收款信息）；
  - 确认定金收款后自动推单至跟单端，完工后催收尾款、生成最终正式发票与箱单并完成发货。
- **跟单工作台**：专属跟单账号首页与 KPI 概览，支持自产生产/外购备货状态流转，新推单与 PI 改单变更自动高亮提醒。
- **我的待办 & 任务指派**：外贸经理可指派、编辑、转派任务给业务员或跟单员，每次指派、接收、汇报、完成均记录溯源时间轴与操作日志。
- **实时消息推送**：基于 SSE 的秒级事件通知与顶部消息铃铛，同事操作后核心页面与菜单角标自动静默刷新。
- **品牌与主题定制**：支持白天 / 暗黑主题一键切换，支持在系统设置中自定义公司中英文名、上传自定义 Logo 及管理多币种收款账户。
- **权限与操作审计**：支持 `owner`（外贸经理）、`sales`（业务员）、`merchandiser`（跟单/采购）角色隔离与操作日志追踪。

---

## 技术栈

- **前端**：React 19、TypeScript、Vite、Ant Design 6、Redux Toolkit、React Router 6
- **后端**：Node.js、TypeScript、Express 5、Mongoose 8、JWT、ExcelJS、Chromium 无头 PDF 导出
- **数据库**：MongoDB 8

---

## 目录结构

```text
Ruiking-crm-v1/
├── backend/       # Express + TypeScript 后端服务（默认端口 8888）
├── frontend/      # React + Vite + Ant Design 前端应用（默认端口 3000）
└── doc/           # 架构与开发参考文档
```

---

## 本地启动指南

### 1. 环境准备

- Node.js >= 20（当前验证环境：Node v24）
- MongoDB >= 7（本地服务默认监听 `127.0.0.1:27017`）

### 2. 克隆项目

```bash
git clone https://github.com/jesen3zz/Ruiking-crm-v1.git
cd Ruiking-crm-v1
```

### 3. 配置后端环境变量

在 `backend/` 目录下创建 `.env.local`（可参考 `.env`）：

```env
PORT=8888
DATABASE=mongodb://127.0.0.1:27017/ruiking_crm
JWT_SECRET=your_jwt_secret
```

### 4. 安装依赖并启动

**启动后端（端口 8888）：**

```bash
cd backend
npm install
npm run dev
```

**启动前端（端口 3000）：**

```bash
cd frontend
npm install
npm run dev
```

启动后访问：`http://localhost:3000`

---

## 角色说明

| 角色 | 标识 | 权限范围 |
| --- | --- | --- |
| 外贸经理 | `owner` | 全局数据查看、业务员筛选与客户指派、任务指派、系统设置与员工账号管理 |
| 业务员 | `sales` | 仅管理本人归属的客户、线索、报价单、PI 与正式发票，接收并处理待办任务 |
| 跟单 / 采购 | `merchandiser` | 默认进入跟单工作台，处理确认定金后的生产/采购备货任务与改单通知 |

---

## License

仅供项目团队内部及授权范围使用，版权归 [jesen3zz](https://github.com/jesen3zz) / RUIKING 所有。
