<template>
  <div class="app">
    <!-- 图片网格 -->
    <scroller class="grid-scroller">
      <div class="grid">
        <div v-for="(row, ri) in gridRows" :key="ri" class="grid-row">
          <div v-for="(img, ci) in row" :key="ci">
            <div v-if="img" class="grid-cell" @click="onImageClick(img)">
              <image class="thumb" :src="'file://' + img.path" resize="cover"></image>
            </div>
          </div>
        </div>
      </div>
      <div style="height: 20px;"></div>
    </scroller>

    <!-- 大图预览遮罩 -->
    <div v-if="previewImg" class="overlay">
      <div class="preview-area" @click="closePreview">
        <image class="preview" :src="'file://' + previewImg.path" resize="contain"></image>
      </div>
      
      <div class="select-btn" @click="confirmSelect">
        <text class="delete-text">选择</text>
      </div>
      <div class="delete-btn" @click="confirmDelete">
        <text class="delete-text">删除</text>
      </div>
    </div>

    <!-- 空状态 -->
    <div v-if="!loading && images.length === 0" class="empty">
      <text class="empty-text">暂无照片</text>
      <text class="empty-sub">/userdisk/Favorite/pics/</text>
    </div>

    <!-- 右下角刷新按钮 -->
    <div class="fab" @click="refresh">
      <text class="fab-text">刷新</text>
    </div>
  </div>
</template>

<script>
const PICS_DIR = '/userdisk/Favorite/pics';
const COLS = 6;
const IMG_EXTS = ['.jpg', '.jpeg', '.png', '.gif', '.bmp', '.webp'];

export default {
  data() {
    return {
      filesBridge: null,
      shell: null,
      modal: null,
      images: [],
      previewImg: null,
      loading: false,
    };
  },
  computed: {
    gridRows() {
      const rows = [];
      for (let i = 0; i < this.images.length; i += COLS) {
        const row = [];
        for (let j = 0; j < COLS; j++) {
          if (this.images[i + j]) {
            row.push(this.images[i + j]);
          }
        }
        rows.push(row);
      }
      return rows;
    },
  },
  mounted() {
    try { this.modal = weex.requireModule('modal'); } catch (e) {}
    setTimeout(() => { this.initBridge(); }, 500);
  },
  methods: {
    toast(msg) {
      if (this.modal && this.modal.toast) {
        this.modal.toast({ message: msg, duration: 1.5 });
      }
    },

    initBridge() {
      try {
        let Bridge = null;
        try { Bridge = require('bridge'); } catch (e) {}
        if (!Bridge && typeof bridge !== 'undefined') Bridge = bridge;

        if (Bridge) {
          if (Bridge.Files) {
            try { this.filesBridge = new Bridge.Files(); }
            catch (e) { this.filesBridge = Bridge.Files; }
          } else {
            this.filesBridge = Bridge;
          }
          
          // 初始化 Shell
          this.shell = Bridge.Shell || (Bridge.default && Bridge.default.Shell) || Bridge;
          
          this.refresh();
        }
      } catch (e) {
        this.toast('初始化失败: ' + e.message);
      }
    },

    isImage(name) {
      const lower = (name || '').toLowerCase();
      return IMG_EXTS.some(ext => lower.endsWith(ext));
    },

    refresh() {
      if (!this.filesBridge || !this.filesBridge.listFiles) {
        this.toast('文件系统不可用');
        return;
      }
      this.loading = true;
      try {
        const list = this.filesBridge.listFiles(PICS_DIR);
        if (list && list.length) {
          this.images = list
            .filter(f => !f.is_dir && this.isImage(f.name))
            .map(f => ({
              name: f.name,
              path: PICS_DIR + '/' + f.name,
              size: f.size || '',
              mtime: f.mtime || 0,
            }))
            .sort((a, b) => b.mtime - a.mtime);
        } else {
          this.images = [];
        }
      } catch (e) {
        this.toast('读取失败: ' + e.message);
        this.images = [];
      }
      this.loading = false;
    },

    onImageClick(img) {
      if (img) this.previewImg = img;
    },

    closePreview() {
      this.previewImg = null;
    },

    confirmDelete() {
      if (!this.previewImg) return;
      
      if (this.modal && this.modal.confirm) {
        this.modal.confirm({
          message: '确定删除这张照片吗？',
          okTitle: '删除',
          cancelTitle: '取消',
        }, (result) => {
          if (result === '删除' || result === 'OK') {
            this.deleteImage();
          }
        });
      } else {
        this.deleteImage();
      }
    },

    confirmSelect() {
      if (!this.previewImg) return;
      try {
        if (typeof $falcon !== 'undefined' && $falcon.trigger) {
          $falcon.trigger('tools_gallery', { path: this.previewImg.path });
        }
        if (this.$page && typeof this.$page.finish === 'function') this.$page.finish();
        else this.previewImg = null;
      } catch(e) {
        this.previewImg = null;
      }
    },

    deleteImage() {
      if (!this.previewImg || !this.shell) {
        this.toast('删除功能不可用');
        return;
      }
      
      const imgPath = this.previewImg.path;
      
      try {
        const cmd = 'rm -f "' + imgPath + '"';
        
        if (this.shell.exec) {
          const res = this.shell.exec(cmd);
          if (res && typeof res.then === 'function') {
            res.then(() => {
              this.toast('删除成功');
              this.previewImg = null;
              setTimeout(() => {
                this.refresh();
              }, 100);
            }).catch((e) => {
              this.toast('删除失败');
            });
          } else {
            this.toast('删除成功');
            this.previewImg = null;
            setTimeout(() => {
              this.refresh();
            }, 100);
          }
        }
      } catch (e) {
        this.toast('删除失败: ' + e.message);
      }
    },
  },
};
</script>

<style scoped>
.app {
  width: 100%;
  height: 100%;
  background-color: #000000;
  overflow: hidden;
}

.grid-scroller {
  flex: 1;
}

.grid {
  padding: 8px;
}

.grid-row {
  flex-direction: row;
  margin-bottom: 8px;
}

.grid-cell {
  width: 150px;
  height: 150px;
  margin-right: 8px;
  background-color: #1c1c1e;
  overflow: hidden;
}

.thumb {
  width: 150px;
  height: 150px;
}

.overlay {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background-color: rgba(0, 0, 0, 0.98);
  flex-direction: row;
}

.preview-area {
  flex: 1;
  justify-content: center;
  align-items: center;
}

.preview {
  width: 800px;
  height: 240px;
}

.delete-btn {
  width: 80px;
  height: 100%;
  background-color: #ca5b45;
  justify-content: center;
  align-items: center;
}

.select-btn {
  width: 80px;
  height: 100%;
  background-color: #3a7bd5;
  justify-content: center;
  align-items: center;
}

.delete-btn:active {
  background-color: #AB4936;
}

.delete-text {
  color: #ffffff;
  font-size: 16px;
  font-weight: 600;
}

.empty {
  position: absolute;
  top: 110px;
  left: 0;
  right: 0;
  align-items: center;
}

.empty-text {
  color: #8e8e93;
  font-size: 16px;
  font-weight: 500;
}

.empty-sub {
  color: #636366;
  font-size: 12px;
  margin-top: 6px;
}

.fab {
  position: absolute;
  right: 16px;
  bottom: 16px;
  width: 56px;
  height: 56px;
  border-radius: 28px;
  background-color: rgba(10, 132, 255, 0.9);
  justify-content: center;
  align-items: center;
  visibility: hidden;
  opacity: 0;
}

.fab:active {
  background-color: rgba(10, 132, 255, 1);
}

.fab-text {
  color: #ffffff;
  font-size: 13px;
  font-weight: 500;
}
</style>
