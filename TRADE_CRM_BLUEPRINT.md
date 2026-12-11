# 外贸全流程 CRM 二创方案（基于 `idurar/idurar-erp-crm` 底座）

> **底座路径**：`/Users/admin/antigravity/trade-crm`  
> **技术栈**：Backend: Node.js + Express 5 + TypeScript + Mongoose (MongoDB) + Pug/Chrome PDF；Frontend: React 19 + Ant Design 6 + Redux Toolkit + Vite 8 + Recharts  
> **开源协议**：GNU AGPLv3（公司内部私有部署使用无商业授权障碍；若未来对外作为 SaaS 提供给第三方客户使用需遵守 AGPL 源码公开义务）  
> **目标周期**：16 周（3-4 个月）

---

## 一、 底座现状盘点：复用 vs 裁剪

通过分析克隆后的真实源码，现有底座已经覆盖了约 **60% 的基础骨架**（认证、模型自动注册 CRUD 路由、报价/订单/发票/PDF 引擎、Recharts 图表），我们采用 **“删繁就简 + 补齐外贸核心链”** 策略：

### 1. 直接复用并扩展的模块
| 现有文件 | 原定位 | 外贸二创定位 |
| :--- | :--- | :--- |
| `backend/src/models/coreModels/Admin.ts` | 管理员账号（目前仅 `owner` 角色） | 扩展为多角色：`owner`（老板/主管）、`sales`（业务员）、`merchandiser`（跟单/采购） |
| `backend/src/models/appModels/Client.ts` | 客户 | 扩展外贸字段（国家、公司名、WhatsApp/社媒、付款习惯、客户等级）+ Excel 批量导入 |
| `backend/src/models/appModels/Lead.ts` | 线索 | 保留并增强：增加跟进记录日志、线索一键转客户/转报价单 |
| `backend/src/models/appModels/Product.ts` | 产品（已有 `sku`/`image`/`costPrice`/`price`） | 去掉餐厅字段（`station`/`prepTime`/`modifierGroups`），增加**自产/外购**、**中英文品名**、**箱规/毛净重/CBM**、关联多供应商 |
| `backend/src/models/appModels/Quote.ts` | 报价单（已有 `items` + `productSnapshot` + `pdf`） | **重点升级为「外贸选品报价表」**：批量带图选品、汇率自动算 USD、内部毛利核算、一键导出带图 Excel/PDF、**勾选产品行转 PI** |
| `backend/src/models/appModels/SalesOrder.ts` | 销售订单（已有 `convert` 转发票） | **改造为 `PI（形式发票）`**：版本号管理、客户确认锁价、**确认后自动拆单推跟单**、登记微信定金/尾款留痕、尾款后才解锁转正式 Invoice |
| `backend/src/models/appModels/Invoice.ts` | 发票（已有 PDF 与附件字段） | **改造为 `Commercial Invoice（正式商业发票）`**，并与新增的箱单（`PackingList`）强关联 |
| `backend/src/controllers/pdfController/index.ts` | Pug + Headless Chrome PDF 生成 | 新增 `pi.pug`、`packinglist.pug`，美化 `quote.pug`（带产品缩略图）和 `invoice.pug` |
| `backend/src/controllers/coreControllers/dashboardController` | 统计看板 | 扩展 4 大外贸业务统计看板（销售漏斗、客户排行、产品/毛利、跟单交期预警） |

### 2. 直接裁剪/隐藏的冗余模块（轻量化关键）
以下餐厅/零售 POS 与库存扣减逻辑**直接从导航菜单和路由中隐藏/移除**，不做复杂仓库总账与财务总账：
* 后端：`POS.ts`、`POSOrder.ts`、`POSShift.ts`、`POSTable.ts`、`POSLoyalty.ts`、`InventoryStock.ts`、`Taxes.ts`（外贸出口免税/单据内手填即可），以及 `appApi.ts` 中的 `/pos/*` 路由。
* 前端：`frontend/src/pages/POS*`、`InventoryStock`、`Taxes` 页面及对应侧边栏菜单项。

---

## 二、 外贸全流程状态机与角色协同规则

```mermaid
flowchart TD
    A["1. 客户 / 线索管理\n(支持 Excel 批量导入)"] --> B["2. 选品报价表 (Quote)\n• 带图批量挑产品\n• 汇率自动算 USD + 内部看毛利\n• 一键导出带图 Excel/PDF"]
    B -->|"勾选客户要下单的产品行\n一键转 PI"| C["3. 形式发票 PI (草稿/待确认)\n• 显示锁定定价与应付定金\n• 客户可反复增减产品/改数量\n• ⚠️ 此时跟单端完全不可见"]
    C -->|"业务点击【客户已确认 PI】\n(可同步填微信通知的定金+截图)"| D["4. 跟单/采购端正式出现订单！\n按 PI 明细行自动拆单"]
    D --> D1["自产产品 → 生产跟单\n(待排产 → 生产中 → 生产完成)"]
    D --> D2["外购产品 → 采购跟单\n(从产品多供应商中选定下单 → 采购中 → 到货验货)"]
    C -.->|"确认后若客户临时增减产品\n发起【PI 升版变更】"| D
    D1 & D2 -->|"全部明细标记【生产/备货完成】"| E["5. 业务通知客户付尾款\n财务微信群通知已打款"]
    E -->|"业务/跟单点击【确认已收尾款】\n(上传微信/水单截图留痕)"| F["6. 解锁一键生成\nCommercial Invoice + 箱单 (Packing List)\n• 自动汇总总箱数/毛净重/CBM\n• 导出英文 PDF 安排发货"]
    F --> G["7. 发货完结 & 自动汇总业务统计看板"]
```

### 角色权限矩阵（扩展 `Admin.role`）

| 模块 / 操作 | `owner` (老板/主管) | `sales` (业务员) | `merchandiser` (跟单/采购) |
| :--- | :---: | :---: | :---: |
| 客户 / 线索 | 全部可见可改 | 仅自己负责的客户/线索 | 只读关联已确认订单的客户名 |
| 产品库 & 供应商管理 | 全部权限 | 查看产品/基准价/选品报价（**可配置是否隐藏供应商底价**） | 全部维护（维护产品装箱规格、多供应商报价） |
| 报价单 (Quote) | 全部可见 | 仅自己创建，增删改查/导出/转 PI | **不可见** |
| PI（待确认草稿） | 全部可见 | 自由增删产品/修改 | **完全不可见** |
| PI（客户已确认） | 全部可见 | 查看进度 / 发起变更 / 确认收款 | **正式可见**，接收变更标红提醒 |
| 生产/采购跟单单 | 全部可见 | 只读跟单进度与预计交期 | **核心操作**：选供应商、填采购价、更新生产/到货进度、确认 PI 变更 |
| 确认定金 / 确认尾款 | 可操作 | 可操作（需填金额+传微信截图） | 可操作（需填金额+传微信截图） |
| 生成 Commercial Invoice & 箱单 | 尾款确认后可生成 | 尾款确认后可生成 | 尾款确认后可生成/核对箱单 |
| 业务统计看板 | 全局公司看板 | 仅个人业绩/客户/订单看板 | 在产/在途交期与供应商采购看板 |

---

## 三、 数据库核心集合（表结构）设计

> MongoDB / Mongoose 集合设计，直接落在 `backend/src/models/appModels/` 下即可自动接入框架引擎。

### 1. `Client`（客户表 —— 改造现有 `Client.ts`）
| 字段名 | 类型 | 说明 |
| :--- | :--- | :--- |
| `clientCode` | String (Unique) | 客户编码（导入去重用，如 `C-2026001`） |
| `companyName` | String (Required) | 客户公司名称 |
| `contactName` | String | 主联系人姓名 |
| `email` / `phone` / `whatsapp` | String | 联系方式 |
| `country` / `address` | String | 国家/地区（用于地区业绩统计）、收货地址 |
| `source` | String | 来源（展会、阿里国际站、社媒、转介绍等） |
| `level` | Enum | `A` / `B` / `C` 客户分级 |
| `defaultIncoterm` | Enum | 默认贸易条款（`FOB`/`CIF`/`EXW`/`DDP`） |
| `assigned` | ObjectId(`Admin`) | 归属业务员 |
| `lastFollowUpAt` | Date | 最近跟进时间（用于沉睡客户统计） |

### 2. `Lead`（线索与跟进表 —— 改造现有 `Lead.ts`）
| 字段名 | 类型 | 说明 |
| :--- | :--- | :--- |
| `company` / `contactName` / `country` / `email` / `whatsapp` | String | 线索基础信息 |
| `status` | Enum | `new`(新线索) / `following`(跟进中) / `quoted`(已报价) / `converted`(已转客户) / `lost`(已流失) |
| `interestedProducts` | String | 意向产品描述 |
| `followUpLogs` | Array | `[{ content, nextFollowDate, createdBy, createdAt }]` 跟进记录 |
| `convertedClient` | ObjectId(`Client`) | 转化后的正式客户 ID |
| `assigned` | ObjectId(`Admin`) | 负责人 |

### 3. `Supplier`（供应商表 —— **新增 `Supplier.ts`**）
| 字段名 | 类型 | 说明 |
| :--- | :--- | :--- |
| `supplierCode` | String (Unique) | 供应商编码 |
| `name` | String (Required) | 供应商名称 |
| `contactName` / `phone` / `wechat` | String | 联系人与微信 |
| `address` | String | 工厂/公司地址 |
| `paymentTerms` | String | 结算方式（如月结/30%定金等） |
| `notes` | String | 备注 |

### 4. `Product`（产品主表 —— 改造现有 `Product.ts`）
| 字段名 | 类型 | 说明 |
| :--- | :--- | :--- |
| `sku` | String (Unique, Index) | 产品 SKU 编码（批量导入主键） |
| `name` / `nameEn` | String (Required) | 中文品名 / **英文品名（PI与Invoice导出用）** |
| `image` / `gallery` | String / Array | 产品主图缩略图（选品与带图报价表用） |
| `category` | ObjectId(`ProductCategory`) | 产品分类 |
| `specificationEn` | String | 英文规格参数（材质、尺寸、认证等） |
| `supplyType` | Enum (Required) | **`self_produced`（自产） / `outsourced`（外购）** |
| `baseCostCny` | Number | 基准成本价（RMB，自产为工厂核算成本，外购可自动取默认供应商价） |
| `defaultPriceUsd` | Number | 默认美金指导价（USD） |
| `moq` | Number | 最小起订量 |
| `unit` | String | 单位（`pcs` / `set` / `ctn`） |
| `hsCode` | String | 海关编码（Commercial Invoice 报关用） |
| `packing` | Embedded Object | 装箱规格：`pcsPerCarton`(每箱装数)、`lengthCm`/`widthCm`/`heightCm`(箱规)、`cbmPerCarton`(单箱体积)、`grossWeightKg`(单箱毛重)、`netWeightKg`(单箱净重) |

### 5. `ProductSupplier`（产品-多供应商报价关联表 —— **新增 `ProductSupplier.ts`**）
> 解决「一个外购产品有多个不同供应商，各自采购价和交期不同」的核心需求。

| 字段名 | 类型 | 说明 |
| :--- | :--- | :--- |
| `product` | ObjectId(`Product`, Index) | 关联产品 |
| `supplier` | ObjectId(`Supplier`, Index) | 关联供应商 |
| `supplierSku` | String | 供应商工厂货号 |
| `purchasePrice` | Number (Required) | 采购单价 |
| `currency` | Enum | `CNY` / `USD` |
| `moq` | Number | 供应商起订量 |
| `leadTimeDays` | Number | 预计交货天数 |
| `isDefault` | Boolean | 是否为默认首选供应商 |
| `notes` | String | 备注（如含税/不含税） |

### 6. `Quote`（选品报价表 —— 改造现有 `Quote.ts`）
| 字段名 | 类型 | 说明 |
| :--- | :--- | :--- |
| `quoteNo` | String (Unique) | 报价单号（如 `QT-202612001`） |
| `client` / `lead` | ObjectId | 关联客户或线索 |
| `incoterm` | Enum | `FOB` / `CIF` / `EXW` / `DDP` |
| `port` | String | 起运港/目的港（如 `FOB Shenzhen`） |
| `exchangeRate` | Number (Required) | 报价基准汇率（如 `7.20`） |
| `currency` | String | 默认 `USD` |
| `validUntil` | Date | 报价有效期 |
| `items` | Array | 明细行：`product`、`sku`、`image`、`nameEn`、`specEn`、`supplyType`、`quantity`、`unit`、`refCostCny`(内部成本快照)、`unitPriceUsd`(报出美金单价)、`marginPercent`(实时毛利率)、`totalUsd`、`cartons`(预估箱数)、`totalCbm`(预估体积)、`totalGrossWeight` |
| `totalUsd` / `totalCartons` / `totalCbm` | Number | 整单汇总 |
| `status` | Enum | `draft` / `sent` / `partially_converted` / `converted` / `expired` |
| `createdBy` | ObjectId(`Admin`) | 业务员 |

### 7. `ProformaInvoice`（形式发票 PI —— 改造现有 `SalesOrder.ts`）
> **核心枢纽表**：锁价、收定金、触发跟单、支持改单升版、尾款后生成正式 Invoice。

| 字段名 | 类型 | 说明 |
| :--- | :--- | :--- |
| `piNo` | String (Unique) | PI 单号（如 `PI-202612001`） |
| `version` | Number (Default `1`) | 当前版本号（每次确认后改单自增 `V2`/`V3`） |
| `sourceQuote` | ObjectId(`Quote`) | 来源报价单 |
| `client` | ObjectId(`Client`, Required) | 客户 |
| `incoterm` / `port` / `exchangeRate` / `currency` | String / Number | 贸易条款与锁单汇率（默认 `USD`） |
| `items` | Array | 锁定明细行（每行带唯一 `lineId` 用于变更比对）：`lineId`、`product`、`sku`、`nameEn`、`supplyType`、`quantity`、`unitPriceUsd`、`totalUsd`、`packingSnapshot`(装箱规格快照) |
| `totalUsd` | Number | PI 总美金金额 |
| `depositPercent` / `depositAmountUsd` | Number | 定金比例（如 `30%`）与应付定金金额 |
| `balanceAmountUsd` | Number | 应付尾款金额（`totalUsd - depositPaidUsd`） |
| `status` | Enum | `draft`(草稿，跟单不可见) → `sent_to_client`(已发客户，跟单不可见) → **`confirmed`(客户已确认，跟单正式可见！)** → `in_production`(生产/采购中) → `ready_to_ship`(货已齐，待尾款) → `balance_paid`(尾款已确认，可出Invoice) → `invoiced`(已出Invoice) → `shipped`(已发货完结) → `cancelled` |
| `customerConfirmedAt` | Date | 客户确认 PI 时间（**跟单可见性开关**） |
| `depositConfirm` | Embedded Object | 微信确认定金留痕：`confirmed`(Boolean)、`paidAmountUsd`、`paidAt`、`proofImage`(微信/水单截图)、`confirmedBy`、`remark` |
| `balanceConfirm` | Embedded Object | 微信确认尾款留痕：`confirmed`(Boolean)、`paidAmountUsd`、`paidAt`、`proofImage`、`confirmedBy`、`remark` |
| `revisionLogs` | Array | PI 升版变更记录：`[{ version, changedBy, changedAt, summary, diffItems }]` |
| `convertedInvoice` | ObjectId(`Invoice`) | 尾款后生成的正式 Commercial Invoice |

### 8. `FulfillmentTask`（生产/采购跟单任务表 —— **新增 `FulfillmentTask.ts`**）
> **只有在 PI 变为 `confirmed` 时自动创建**；按 PI 明细行的 `supplyType` 自动分流给生产或采购。

| 字段名 | 类型 | 说明 |
| :--- | :--- | :--- |
| `taskNo` | String (Unique) | 跟单单号（如 `FT-202612001-01`） |
| `pi` | ObjectId(`ProformaInvoice`, Index) | 关联 PI |
| `piLineId` | String | 关联 PI 明细行 ID（用于 PI 改单精准匹配） |
| `clientName` | String | 冗余客户简称（方便跟单查看） |
| `taskType` | Enum | **`production`（自产生产） / `procurement`（外购采购）** |
| `product` / `sku` / `name` / `image` | ObjectId / String | 产品信息快照 |
| `targetQuantity` | Number | 目标交付数量 |
| `selectedSupplier` | ObjectId(`Supplier`) | 外购时从 `ProductSupplier` 中选定的本次下单供应商 |
| `actualPurchasePriceCny` | Number | 本次实际采购/核算单价（RMB，用于后台算真实预估毛利） |
| `expectedReadyDate` | Date | 预计完工/到货交期（用于逾期预警） |
| `actualReadyDate` | Date | 实际完工/到货日期 |
| `status` | Enum | `pending`(待安排) → `in_progress`(生产/采购中) → `qc_passed`(验货合格) → `ready`(已备齐) / `cancelled` |
| `changeAlert` | Embedded Object | **PI 改单同步提醒**：`hasUnreadChange`(Boolean)、`changeType`(`added`/`qty_changed`/`removed`)、`oldQty`、`newQty`、`acknowledgedBy`、`acknowledgedAt` |
| `progressLogs` | Array | 跟单进度日志（日期、备注、大货照片） |
| `assignedTo` | ObjectId(`Admin`) | 负责跟单/采购员 |

### 9. `CommercialInvoice` & `PackingList`（正式发票与箱单 —— 改造 `Invoice.ts`）
> **强卡点**：仅当关联 PI 的 `balanceConfirm.confirmed === true` 时允许生成。

* 在现有 `Invoice.ts` 上扩展：
  * `invoiceNo`（与 PI 联动，如 `INV-202612001`）、`sourcePi`（关联 PI）、`invoiceDate`、`incoterm`、`portOfLoading`、`portOfDestination`、`shippingMarks`(唛头)、`vesselOrTrackingNo`(提单/物流单号)、`shippedAt`(发货日期)
  * 内嵌或关联 `packingList` 明细：按箱号（`Carton No. 1-50`）汇总每行产品的实装数量、箱数、单箱/总毛重、单箱/总净重、总体积（CBM），支持出货前微调并一键导出 **Commercial Invoice PDF** 和 **Packing List PDF**。

---

## 四、 核心改造清单（精确到代码模块）

### 模块 1：底座瘦身与多角色权限（第 1-2 周）
1. 清理前端导航与后端路由中的餐厅 POS 模块（`backend/src/routes/appRoutes/appApi.ts` 第 39-69 行及前端 POS 菜单）。
2. 改造 `backend/src/models/coreModels/Admin.ts` 与鉴权中间件：支持 `owner` / `sales` / `merchandiser` 三类角色及数据隔离过滤。
3. 补齐后端多币种汇率配置项（`Setting` 中增加默认 USD/CNY 汇率、公司英文抬头、默认收款美金银行账户信息）。

### 模块 2：基础主数据 + Excel 批量导入（第 3-5 周）
1. 新建 `Supplier.ts`、`ProductSupplier.ts` 并改造 `Client.ts`、`Lead.ts`、`Product.ts`。
2. 后端安装 `exceljs`，新增统一批量导入接口：
   * `POST /api/client/import/preview` & `/confirm`（客户导入预校验 + 入库）
   * `POST /api/product/import/preview` & `/confirm`（产品主表 + 装箱规格导入）
   * `POST /api/productsupplier/import/preview` & `/confirm`（按 SKU + 供应商名批量绑定多供应商报价）
3. 前端在「客户管理」「产品管理」页增加【下载模板】【批量导入（带错误行提示预览）】弹窗。

### 模块 3：核心亮点 —— 「选品报价表」工作台（第 6-8 周）
1. 改造 `frontend/src/modules/QuoteModule/Forms/`：
   * 新增 **【选品弹窗】**：左侧分类树 + 顶部 SKU/品名/自产外购搜索 + 带产品缩略图的复选框列表，一键批量加购到报价表。
   * 报价明细表采用**类 Excel 行内编辑**：顶部填汇率（如 `7.20`）和统一加价率，自动填充每行 USD 单价；内部列显示 `参考成本(RMB)` 与 `实时毛利率(%)`（低于阈值标黄预警），底部实时汇总 `总美金 / 总箱数 / 总 CBM`。
2. 导出能力：
   * 改造 `backend/src/pdf/quote.pug`（生成带产品缩略图的英文 PDF 报价表，自动隐藏内部成本列）。
   * 新增 `GET /api/quote/:id/export-excel`（用 `exceljs` 生成嵌图英文 Excel 报价表）。
3. **勾选转 PI**：改造 `backend/src/controllers/appControllers/quoteController/index.ts` 中尚未实现的 `methods.convert`（第 227 行），改为 `POST /api/quote/convert-to-pi/:id`，接收前端勾选的 `selectedItemIds`，一键生成 `ProformaInvoice` 草稿。

### 模块 4：PI 形式发票 + 改单升版 + 确认触发跟单（第 9-11 周）
1. 将 `SalesOrder` 改造为 `ProformaInvoice`，实现 4 个核心自定义接口：
   * `POST /api/pi/:id/confirm`：**客户确认 PI** → 状态置为 `confirmed`，**按明细行的 `supplyType` 自动批量生成 `FulfillmentTask`**，此时跟单/采购工作台才正式显示该订单！
   * `POST /api/pi/:id/revise`：**PI 变更升版** → 若 PI 尚未确认，直接修改；若已确认，版本号 +1，按 `lineId` 比对差异，自动给新增行创建新跟单单（标蓝）、给减量/删除行写入 `changeAlert`（标红待跟单确认）。
   * `POST /api/pi/:id/confirm-deposit`：业务/跟单收到财务微信通知后点击确认定金（上传截图留痕）。
   * `POST /api/pi/:id/confirm-balance`：确认尾款到账（上传截图留痕，**解锁生成正式 Invoice 按钮**）。
2. 在 `backend/src/controllers/pdfController/index.ts` 的 `pugFiles` 加入 `'pi'`，编写 `backend/src/pdf/pi.pug`（显示锁定定价、应付定金金额、美金收款银行账户）。

### 模块 5：跟单/采购协同工作台 + 尾款后出 Invoice & 箱单（第 12-14 周）
1. 新增前端「跟单工作台」页面（分 Tab：`生产跟单(自产)` / `采购跟单(外购)` / `变更待确认(红点提示)`）：
   * 外购任务支持一键弹出该产品绑定的所有 `ProductSupplier` 比价列表，勾选本次下单供应商并填实际采购价。
   * 跟单更新进度/上传大货图 → 全部任务标记 `ready` 后，PI 状态自动流转为 `ready_to_ship` 通知业务员催尾款。
2. 改造 `salesOrderController` 的转发票逻辑为 `POST /api/pi/:id/generate-invoice`：
   * 强校验 `pi.balanceConfirm.confirmed === true`（否则接口直接拒绝）。
   * 自动生成 `Commercial Invoice` + `Packing List`（按产品箱规自动算总箱数/毛净重/CBM，允许发货前微调），支持导出 `invoice.pug` 与 `packinglist.pug` 英文 PDF，并登记物流/提单号完结订单。

### 模块 6：4 大业务统计看板与联调上线（第 15-16 周）
1. 扩展 `backend/src/controllers/coreControllers/dashboardController` 聚合查询接口 + 前端 `Recharts` 图表：
   * 销售漏斗（线索 → 报价 → PI 成交转化率）& 业务员月度业绩(USD)排行
   * 客户成交 Top 榜 & 超过 30 天未跟进的沉睡客户提醒
   * 热销产品 Top 榜 & **订单预估毛利统计**（按 PI 美金与跟单实际采购成本核算）
   * 在制/在途订单状态分布 & **临期/逾期交期红黄灯预警**
2. 历史客户/产品 Excel 批量导入试跑、业务与跟单角色联调、Docker 部署上线。

---

## 五、 本地启动当前克隆底座的步骤

1. **安装依赖**（需要本机有 MongoDB 或使用云端 MongoDB Atlas 连接串）：
   ```bash
   cd /Users/admin/antigravity/trade-crm/backend && npm install
   cd /Users/admin/antigravity/trade-crm/frontend && npm install
   ```
2. **配置环境变量**：复制 `backend/.env`（填入 `DATABASE=mongodb://...` 与 `JWT_SECRET`），初始化管理员后启动：
   ```bash
   # 后端初始化与启动
   cd /Users/admin/antigravity/trade-crm/backend && npm run setup && npm run dev
   # 前端启动
   cd /Users/admin/antigravity/trade-crm/frontend && npm run dev
   ```
