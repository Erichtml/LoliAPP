# 支付平台 V1 接入说明

当前后端已切换为 V1 接口。

## 使用接口

- 后端下单：`https://yzf.516idc.cn/mapi.php`
- 页面跳转兼容：以后如需改跳转支付，可使用 `https://yzf.516idc.cn/submit.php`
- 回调：`notify_url` / `return_url`，由本服务端 `/api/pay/notify` 和 `/api/pay/return` 处理

## V1 配置

`server/config.json` 中只需要：

```json
"payment": {
  "enabled": true,
  "gateway": "https://yzf.516idc.cn",
  "pid": "商户ID",
  "key": "商户密钥",
  "notify_url": "https://131452078.xyz/api/pay/notify",
  "return_url": "https://131452078.xyz/api/pay/return"
}
```

不再使用 V2 的 RSA 私钥、公钥、timestamp。

## 签名规则

1. 取所有非空参数。
2. 排除 `sign` 和 `sign_type`。
3. 按参数名 ASCII 升序排序。
4. 拼接为 `a=b&c=d`。
5. 末尾追加商户密钥 `key` 后做 MD5，小写 hex。

## 当前后端发送字段

```text
pid
type
out_trade_no
notify_url
return_url
name
money
param
sign_type=MD5
sign
```

## 回调处理

后端会校验 V1 MD5 签名，并要求：

```text
trade_status=TRADE_SUCCESS
```

校验通过后自动生成授权卡密并绑定到订单设备。
