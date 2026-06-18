<template>
    <div class="container">
        <div class="header">
            <text class="header-title">文件管理</text>
            <div class="header-actions">
                <div class="header-btn-box" @click="goParent">
                    <image class="header-btn-icon" :src="require('../images/icons/skip_previous.png')" resize="contain" />
                    <text class="header-btn">上一级</text>
                </div>
                <div class="header-btn-box" @click="addBookmark">
                    <image class="header-btn-icon" :src="require('../images/icons/bookmark.png')" resize="contain" />
                    <text class="header-btn">收藏</text>
                </div>
                <div class="header-btn-box" @click="toggleBookmarks">
                    <image class="header-btn-icon" :src="require('../images/icons/favorite.png')" resize="contain" />
                    <text class="header-btn">书签</text>
                </div>
                <div class="header-btn-box" @click="closePage">
                    <image class="header-btn-icon" :src="require('../images/icons/close.png')" resize="contain" />
                    <text class="header-btn">关闭</text>
                </div>
            </div>
        </div>

        <div class="path-bar">
            <text class="path-text">{{ currentPath }}</text>
        </div>
        
        <div class="clipboard-bar" v-if="clipboard">
            <text class="clipboard-text">待粘贴: {{ clipboard.sourceEntry.name }} ({{ clipboard.action === 'copy' ? '复制' : '剪切' }})</text>
            <div class="clipboard-actions">
                <text class="clipboard-btn clipboard-btn-cancel" @click="cancelClipboard">取消</text>
                <text class="clipboard-btn clipboard-btn-paste" @click="pasteClipboard">粘贴到此</text>
            </div>
        </div>

        <div class="clipboard-bar" v-if="archivePreviewRoot">
            <text class="clipboard-text">临时预览: {{ archiveSourceName }}</text>
            <div class="clipboard-actions">
                <text class="clipboard-btn clipboard-btn-cancel" @click="exitArchivePreview">退出预览</text>
            </div>
        </div>

        <div class="clipboard-bar" v-if="extractArchiveTarget">
            <text class="clipboard-text">解压: {{ extractArchiveTarget.name }}</text>
            <div class="clipboard-actions">
                <text class="clipboard-btn clipboard-btn-cancel" @click="cancelExtractArchive">取消</text>
                <text class="clipboard-btn clipboard-btn-paste" @click="extractArchiveToCurrentDirectory">解压到此</text>
            </div>
        </div>

        <scroller class="list-scroller" scroll-direction="vertical">
            <div v-if="isLoading" class="empty-block">
                <text class="empty-text">加载中...</text>
            </div>
            <div v-else-if="entries.length === 0" class="empty-block">
                <text class="empty-text">目录为空</text>
            </div>
            <div v-else>
                <div v-for="entry in entries" :key="entry.path" class="entry-row" @click="handleEntryClick(entry)">
                    <image v-if="entry.type === 'directory'" class="entry-icon" :src="require('../images/icons/folder.png')" resize="contain" />
                    <image v-else-if="isImageFile(entry)" class="entry-icon" :src="require('../images/icons/file_image.png')" resize="contain" />
                    <image v-else-if="isAppFile(entry)" class="entry-icon" :src="require('../images/icons/file_app.png')" resize="contain" />
                    <image v-else-if="isAudioFile(entry)" class="entry-icon" :src="require('../images/icons/file_audio.png')" resize="contain" />
                    <image v-else-if="isVideoFile(entry)" class="entry-icon" :src="require('../images/icons/file_video.png')" resize="contain" />
                    <image v-else-if="isArchiveFile(entry)" class="entry-icon" :src="require('../images/icons/file_archive.png')" resize="contain" />
                    <image v-else-if="isCodeFile(entry)" class="entry-icon" :src="require('../images/icons/file_code.png')" resize="contain" />
                    <image v-else-if="isTextFile(entry)" class="entry-icon" :src="require('../images/icons/file_text.png')" resize="contain" />
                    <image v-else class="entry-icon" :src="require('../images/icons/file.png')" resize="contain" />
                    <div class="entry-main">
                        <text class="entry-name">{{ entry.name }}</text>
                        <text class="entry-meta">{{ isDirectory(entry) ? '目录' : formatSize(entry.size) }}</text>
                    </div>
                </div>
            </div>
            <div class="bottom-gap"></div>
        </scroller>

        <div v-if="unknownFormatPending" class="modal-mask" @click="closeUnknownModal">
            <div class="modal-card" @click.stop>
                <text class="modal-title">未知格式</text>
                <text class="modal-desc">无法确定文件格式，是否强制按文本打开？</text>
                <div class="modal-actions">
                    <div class="modal-btn modal-btn-primary" @click="forceOpenSelected">
                        <text class="modal-btn-text modal-btn-text-primary">强制打开</text>
                    </div>
                    <div class="modal-btn" @click="closeUnknownModal">
                        <text class="modal-btn-text">取消</text>
                    </div>
                </div>
            </div>
        </div>
        
        <div v-if="showActionSheet" class="modal-mask" @click="closeActionSheet">
            <div class="action-sheet" @click.stop>
                <text class="action-sheet-title">{{ actionTarget ? actionTarget.name : '' }}</text>
                <div class="action-sheet-item" @click="openSelectedEntry">
                    <image class="action-sheet-icon" :src="require('../images/icons/open_in_new.png')" resize="contain" />
                    <text class="action-sheet-text">打开</text>
                </div>
                <div v-if="actionTarget && isArchiveFile(actionTarget)" class="action-sheet-item" @click="chooseExtractDirectory">
                    <image class="action-sheet-icon" :src="require('../images/icons/file_archive.png')" resize="contain" />
                    <text class="action-sheet-text">解压到目录</text>
                </div>
                <div class="action-sheet-item" @click="doRename">
                    <image class="action-sheet-icon" :src="require('../images/icons/edit.png')" resize="contain" />
                    <text class="action-sheet-text">重命名</text>
                </div>
                <div class="action-sheet-item action-sheet-danger" @click="doDelete">
                    <image class="action-sheet-icon" :src="require('../images/icons/delete.png')" resize="contain" />
                    <text class="action-sheet-text-danger">删除</text>
                </div>
                <div class="action-sheet-cancel" @click="closeActionSheet">
                    <text class="action-sheet-text">取消</text>
                </div>
            </div>
        </div>

        <div v-if="showDeleteConfirm" class="modal-mask" @click="closeDeleteConfirm">
            <div class="modal-card" @click.stop>
                <text class="modal-title">二次确认删除</text>
                <text class="modal-desc">确认删除该文件？此操作不可恢复。</text>
                <text v-if="deleteTarget" class="modal-subdesc">{{ deleteTarget.name }}</text>
                <text v-if="deleteTarget" class="modal-subdesc">{{ deleteTarget.path }}</text>
                <text v-if="deleteTarget" class="modal-subdesc">{{ formatSize(deleteTarget.size) }}</text>
                <div class="modal-actions">
                    <div class="modal-btn modal-btn-danger" @click="confirmDeleteNow">
                        <text class="modal-btn-text modal-btn-text-danger">确认删除</text>
                    </div>
                    <div class="modal-btn" @click="closeDeleteConfirm">
                        <text class="modal-btn-text">取消</text>
                    </div>
                </div>
            </div>
        </div>

        <div v-if="amrPreview" class="modal-mask" @click="closeAmrPreview">
            <div class="modal-card modal-card-wide" @click.stop>
                <text class="modal-title">安装包预览</text>
                <div class="amr-preview-top">
                    <image v-if="amrPreview.iconData" class="amr-icon" :src="amrPreview.iconData" resize="contain" />
                    <div class="amr-meta">
                        <text class="amr-name">{{ amrPreview.name }}</text>
                        <text class="amr-sub">大小：{{ formatSize(amrPreview.size) }}</text>
                        <text v-if="amrPreview.appId" class="amr-sub">AppID：{{ amrPreview.appId }}</text>
                        <text v-if="amrPreview.version" class="amr-sub">版本：{{ amrPreview.version }}</text>
                        <text v-if="amrPreview.build" class="amr-sub">Build：{{ amrPreview.build }}</text>
                    </div>
                </div>
                <div class="modal-actions">
                    <div class="modal-btn modal-btn-primary" @click="confirmInstallAmr">
                        <text class="modal-btn-text modal-btn-text-primary">确认安装</text>
                    </div>
                    <div class="modal-btn" @click="closeAmrPreview">
                        <text class="modal-btn-text">取消</text>
                    </div>
                </div>
            </div>
        </div>

        <div class="toast-bar" v-if="statusText">
            <text class="toast-msg">{{ statusText }}</text>
        </div>

        <div v-if="showBookmarks" class="modal-mask" @click="showBookmarks = false">
            <div class="action-sheet bookmark-sheet" @click.stop>
                <text class="action-sheet-title">文件书签</text>
                <div v-if="bookmarks.length === 0" class="empty-block" style="padding: 20px">
                    <text class="empty-text">暂无收藏</text>
                </div>
                <scroller v-else class="bookmark-scroller" scroll-direction="vertical">
                    <div v-for="bm in bookmarks" :key="bm.path" class="action-sheet-item bookmark-item" @click="goToBookmark(bm)">
                        <image class="action-sheet-icon" :src="require('../images/icons/folder.png')" resize="contain" />
                        <div class="bookmark-info">
                            <text class="action-sheet-text bookmark-name">{{ bm.name }}</text>
                            <text class="action-sheet-text bookmark-path">{{ bm.path }}</text>
                        </div>
                        <text class="action-sheet-text bookmark-delete" @click.stop="removeBookmark(bm.path)">删除</text>
                    </div>
                    <div class="bookmark-bottom-gap"></div>
                </scroller>
                <div class="action-sheet-cancel" @click="showBookmarks = false">
                    <text class="action-sheet-text">关闭</text>
                </div>
            </div>
        </div>
    </div>
</template>

<style lang="less" scoped>
@import url('fileManager.less');
</style>

<script>
import fileManager from './fileManager';
export default fileManager;
</script>
