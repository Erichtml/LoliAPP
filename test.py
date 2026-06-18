#!/usr/bin/env python3
"""
排查前端显示乱图的原因
"""
import requests
import os
from urllib.parse import quote

BASE_URL = "https://api.loliyo.cc"
SAVE_DIR = "./frontend_debug"
os.makedirs(SAVE_DIR, exist_ok=True)

# 已知可用的真实图片URL
IMAGE_URL = "https://cdn-msp.jmapinodeudzn.net/media/photos/1439690/00001.webp"
PHOTO_ID = 1439690


def test(name, url):
    print(f"\n{'='*50}")
    print(f"  测试: {name}")
    print(f"  URL: {url[:100]}...")
    try:
        resp = requests.get(url, timeout=30)
        ct = resp.headers.get("Content-Type", "")
        size = len(resp.content) / 1024
        print(f"  状态: {resp.status_code}")
        print(f"  Content-Type: {ct}")
        print(f"  大小: {size:.1f} KB")

        if resp.status_code == 200 and "image" in ct:
            path = os.path.join(SAVE_DIR, f"{name}.jpg")
            with open(path, "wb") as f:
                f.write(resp.content)
            print(f"  ✅ 已保存: {path}")
        else:
            print(f"  ❌ 响应: {resp.text[:200]}")
    except Exception as e:
        print(f"  💥 {e}")


if __name__ == "__main__":
    encoded = quote(IMAGE_URL, safe="")

    # 1. 纯代理（不传photo_id）
    test("1_pure_proxy",
         f"{BASE_URL}/ss/jm/image?url={encoded}")

    # 2. 带photo_id（应该检测到jmapinodeudzn不解扰）
    test("2_with_photo_id",
         f"{BASE_URL}/ss/jm/image?url={encoded}&photo_id={PHOTO_ID}")

    # 3. smart接口
    test("3_smart_endpoint",
         f"{BASE_URL}/ss/jm/image/{PHOTO_ID}/0")

    # 4. 看看chapter接口返回的URL是什么
    print(f"\n{'='*50}")
    print("  检查 chapter 接口返回的图片URL")
    try:
        resp = requests.get(f"{BASE_URL}/ss/jm/chapter/{PHOTO_ID}", timeout=30)
        data = resp.json()
        if data.get("code") == 1:
            images = data["data"]["images"][:2]
            for img in images:
                print(f"  [{img['index']}] url = {img['url']}")
                print(f"       proxy = {img['proxy_url']}")
                
                # 检查URL里是否还有JmImageDetail
                if "JmImageDetail" in img["url"]:
                    print(f"       ⚠️  URL仍然包含 JmImageDetail！缓存未清除！")
                
                # 检查URL域名
                url = img["url"]
                if "jmapiproxy" in url or "jmapinodeudzn" in url or "jmapinode" in url:
                    print(f"       ✅ 代理CDN域名，不应解扰")
                else:
                    print(f"       ℹ️  非代理CDN: 可能需要解扰")
        else:
            print(f"  ❌ {data.get('error')}")
    except Exception as e:
        print(f"  💥 {e}")

    # 5. 对比
    print(f"\n{'='*50}")
    print("  结论判断:")
    print("  - 打开 frontend_debug/ 目录对比3张图")
    print("  - 如果 1_pure_proxy 正常但 2_with_photo_id 乱 → _need_descramble没生效")
    print("  - 如果两张都正常但 3_smart 乱 → chapter缓存了旧的错误URL")
    print("  - 如果都正常 → 前端缓存问题，清浏览器缓存")