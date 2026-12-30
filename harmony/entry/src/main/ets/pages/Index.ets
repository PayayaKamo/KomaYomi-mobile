import { common } from '@kit.AbilityKit'
import { preferences } from '@kit.ArkData'
import { ProjectStore, ProjectSummary } from '../store/ProjectStore'
import { Book, Chapter, Page, langName } from '../generated/lib/harmonyBook'
import {
  ReadingSpot, dueLabel, dueSpots, readPosition, readSpots, reviewDay, spotKey, toggleSpot
} from '../store/ReadingSpots'
import { Reader } from './Reader'
import { Practice } from './Practice'
import { pageColumns, pageLanguages, pagePositions } from '../store/PageBrowser'

@Entry
@Component
struct Index {
  private store?: ProjectStore
  private progress?: preferences.Preferences
  private projectId: string = ''
  @State projects: ProjectSummary[] = []
  @State book: Book | undefined = undefined
  @State chapterIndex: number = -1
  @State pageLayout: string = 'grid'
  @State gridWidth: number = 320
  @State onlyNotes: boolean = false
  @State start: ReadingSpot | undefined = undefined
  @State bookmark: ReadingSpot | undefined = undefined
  @State spots: ReadingSpot[] = []
  @State showingSpots: boolean = false
  @State practiceQueue: ReadingSpot[] = []
  @State today: number = reviewDay()
  @State showingNotes: boolean = false
  @State busy: string = ''
  @State error: string = ''

  aboutToAppear(): void {
    const context = this.getUIContext().getHostContext() as common.UIAbilityContext
    this.store = new ProjectStore(context)
    this.run('读取书库…', async (store: ProjectStore) => {
      this.projects = await store.list()
      try {
        this.progress = preferences.getPreferencesSync(context, { name: 'positions' })
        const layout = this.progress.getSync('pageLayout', 'grid')
        if (layout === 'compact' || layout === 'list') this.pageLayout = layout
      } catch {
        this.error = '无法打开阅读进度，仍可阅读。'
      }
    })
  }

  onPageShow(): void {
    this.today = reviewDay()
  }

  private async run(message: string, action: (store: ProjectStore) => Promise<void>): Promise<void> {
    if (this.busy || !this.store) return
    this.busy = message
    this.error = ''
    try {
      await action(this.store)
    } catch (error) {
      this.error = (error as Error).message || '无法读取工程，请检查文件后重试。'
    } finally {
      this.busy = ''
    }
  }

  private open(row?: ProjectSummary): void {
    this.run(row ? '正在打开…' : '正在导入工程…', async (store: ProjectStore) => {
      const opened = row ? await store.open(row.id) : await store.pick()
      if (!opened) return
      const summary = opened.summary
      if (!row) this.projects = [summary, ...this.projects]
      const book = opened.book
      this.projectId = summary.id
      this.bookmark = undefined
      this.spots = []
      try {
        if (this.progress) {
          this.bookmark = readPosition(book, this.progress.getSync(summary.id, '') as string)
          const values = this.progress.getSync('spots/' + summary.id, ['']) as string[]
          if (Array.isArray(values)) this.spots = readSpots(book, values)
        }
      } catch {
        this.error = '无法读取进度或书签，请选择章节。'
      }
      this.book = book
    })
  }

  private confirmRemove(row: ProjectSummary): void {
    this.getUIContext().showAlertDialog({
      title: '从书库移除？',
      message: row.name + ' 的本地副本、书签和阅读进度将被删除，原工程文件不受影响。',
      primaryButton: { value: '取消', action: () => {} },
      secondaryButton: {
        value: '移除',
        fontColor: '#D2574A',
        action: () => {
          this.run('正在移除…', async (store: ProjectStore) => {
            await store.remove(row.id)
            this.projects = this.projects.filter((project: ProjectSummary) => project.id !== row.id)
            this.progress?.deleteSync(row.id)
            this.progress?.deleteSync('spots/' + row.id)
            await this.progress?.flush()
          })
        }
      }
    })
  }

  private async save(mark: ReadingSpot): Promise<void> {
    this.bookmark = mark
    try {
      this.progress?.putSync(this.projectId, JSON.stringify(mark))
      await this.progress?.flush()
    } catch {
      this.error = '未能保存阅读进度。'
    }
  }

  private writeSpots(key: string, spots: ReadingSpot[]): boolean {
    if (!this.progress) return false
    try {
      if (spots.length) {
        this.progress.putSync(key, spots.map((spot: ReadingSpot) => JSON.stringify(spot)))
      } else {
        this.progress.deleteSync(key)
      }
      return true
    } catch {
      return false
    }
  }

  private async saveSpots(next: ReadingSpot[]): Promise<boolean> {
    if (this.busy) return false
    this.busy = '正在保存书签…'
    const key = 'spots/' + this.projectId
    let written = false
    try {
      written = this.writeSpots(key, next)
      if (!written || !this.progress) throw new Error('无法写入书签')
      await this.progress.flush()
      this.spots = next
      return true
    } catch {
      // Do not let a later reading-position flush persist a failed grade.
      if (written && !this.writeSpots(key, this.spots)) {
        this.error = '书签写入失败，请重新打开工程。'
      }
      try {
        this.getUIContext().getPromptAction().showToast({ message: '未能保存书签，请稍后重试。' })
      } catch {
        this.error = '未能保存书签，请稍后重试。'
      }
      return false
    } finally {
      this.busy = ''
    }
  }

  private toggle(mark: ReadingSpot): void {
    this.saveSpots(toggleSpot(this.spots, mark))
  }

  private saveGrade(mark: ReadingSpot): Promise<boolean> {
    const key = spotKey(mark)
    return this.saveSpots(this.spots.map((spot: ReadingSpot) => spotKey(spot) === key ? mark : spot))
  }

  private practice(onlyDue: boolean): void {
    this.today = reviewDay()
    this.practiceQueue = onlyDue ? dueSpots(this.spots, this.today) : this.spots.slice()
  }

  onBackPress(): boolean {
    if (this.busy) return true
    if (this.showingNotes) this.showingNotes = false
    else if (this.start) this.start = undefined
    else if (this.practiceQueue.length) {
      this.practiceQueue = []
      this.today = reviewDay()
    }
    else if (this.showingSpots) this.showingSpots = false
    else if (this.chapterIndex >= 0) {
      this.onlyNotes = false
      this.chapterIndex = -1
    }
    else if (this.book) this.book = undefined
    else return false
    return true
  }

  @Builder
  private header(title: string, caption: string) {
    Row({ space: 12 }) {
      if (this.book) {
        Button('‹').width(40).height(40).backgroundColor('#1F2530').fontSize(26)
          .accessibilityText('返回').onClick(() => { this.onBackPress() })
      } else {
        Image($r('app.media.app_icon')).width(46).height(46).borderRadius(12)
      }
      Column({ space: 3 }) {
        Text(title).fontColor('#E8ECF3').fontSize(22).fontWeight(FontWeight.Bold)
          .maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis })
        Text(caption).fontColor('#9AA6B8').fontSize(13).maxLines(1)
      }.alignItems(HorizontalAlign.Start).layoutWeight(1)
    }.width('100%').padding({ top: 12, bottom: 6 })
  }

  @Builder
  private shelf() {
    this.header('KomaYomi', '格读  ·  本地书库')
    if (!this.projects.length) {
      Column({ space: 14 }) {
        Image($r('app.media.app_icon')).width(86).height(86).borderRadius(24)
        Text('打开第一本漫画').fontSize(22).fontWeight(FontWeight.Bold).fontColor('#E8ECF3')
        Text('在桌面版或网页版中选择打包工程，\n将包含图片的 .mnproj 文件传到本机。')
          .fontSize(14).lineHeight(23).textAlign(TextAlign.Center).fontColor('#9AA6B8')
      }.width('100%').layoutWeight(1).justifyContent(FlexAlign.Center)
    } else {
      List({ space: 12 }) {
        ForEach(this.projects, (row: ProjectSummary) => {
          ListItem() {
            Row({ space: 12 }) {
              Column({ space: 8 }) {
                Text(row.name).fontSize(17).fontColor('#E8ECF3').fontWeight(FontWeight.Medium)
                  .maxLines(2).textOverflow({ overflow: TextOverflow.Ellipsis })
                Text(row.pageCount + ' 页  ·  ' + row.imageCount + ' 张图片').fontSize(13).fontColor('#9AA6B8')
              }.alignItems(HorizontalAlign.Start).layoutWeight(1).onClick(() => { this.open(row) })
              Button('移除').fontSize(13).fontColor('#EBA1A1').backgroundColor('#30252B')
                .height(36).onClick(() => { this.confirmRemove(row) })
            }.width('100%').padding(16).backgroundColor('#171B23').borderRadius(16)
          }
        }, (row: ProjectSummary) => row.id)
      }.layoutWeight(1).width('100%')
    }
    Button('打开工程…').width('100%').height(50).backgroundColor('#7AA2FF')
      .fontColor('#0E1116').fontWeight(FontWeight.Bold).onClick(() => { this.open() })
    Text('仅导入本地副本，支持含图片的 .mnproj').fontSize(12).fontColor('#9AA6B8')
  }

  @Builder
  private contents(book: Book) {
    this.header(book.name, book.chapters.length + ' 话  ·  ' + book.pageCount + ' 页')
    Button('我的书签  ·  ' + this.spots.length).fontColor('#FFD180').backgroundColor('#302B24')
      .width('100%').height(42).fontSize(15).onClick(() => {
        this.today = reviewDay()
        this.showingSpots = true
      })
    if (this.bookmark) {
      Button('继续阅读  ·  ' + book.chapters[this.bookmark.chapter].title + '  ·  第 ' +
        (this.bookmark.page + 1) + ' 页')
        .fontColor('#AFC7FF').fontSize(15).height(48).width('100%').backgroundColor('#22304F')
        .onClick(() => {
          if (this.bookmark) {
            this.chapterIndex = this.bookmark.chapter
            this.start = this.bookmark
          }
        })
    }
    List({ space: 12 }) {
      ForEach(book.chapters, (chapter: Chapter, index: number) => {
        ListItem() {
          Row({ space: 14 }) {
            this.thumbnail(chapter.pages[0], 62)
            Column({ space: 6 }) {
              Text(chapter.volume).fontSize(13).fontColor('#AFC7FF').maxLines(1)
              Text(chapter.title).fontSize(18).fontColor('#E8ECF3').fontWeight(FontWeight.Bold).maxLines(1)
              Text(chapter.pages.length + ' 页  ·  ' + chapter.languages.join(' / ').toUpperCase())
                .fontSize(12).fontColor('#9AA6B8').maxLines(1)
            }.alignItems(HorizontalAlign.Start).layoutWeight(1)
            Text('›').fontSize(24).fontColor('#9AA6B8')
          }.width('100%').padding(14).backgroundColor('#171B23').borderRadius(16)
            .onClick(() => { this.chapterIndex = index })
        }
      }, (_chapter: Chapter, index: number) => index.toString())
    }.layoutWeight(1).width('100%')
  }

  @Builder
  private bookmarks(book: Book) {
    this.header('我的书签  ·  ' + this.spots.length, book.name)
    if (!this.spots.length) {
      Text('阅读时点「+ 书签」收藏整页或当前格。').layoutWeight(1).fontColor('#9AA6B8').fontSize(15)
    } else {
      List({ space: 10 }) {
        ForEach(this.spots, (spot: ReadingSpot) => {
          ListItem() {
            Row({ space: 10 }) {
              Row({ space: 12 }) {
                this.thumbnail(book.chapters[spot.chapter].pages[spot.page], 48)
                Column({ space: 6 }) {
                  Text(book.chapters[spot.chapter].volume + ' · ' + book.chapters[spot.chapter].title)
                    .fontSize(14).fontColor('#AFC7FF').maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis })
                  Text('第 ' + (spot.page + 1) + ' 页 · ' + (spot.panel < 0 ? '整页' : '第 ' + (spot.panel + 1) + ' 格'))
                    .fontSize(16).fontColor('#E8ECF3').fontWeight(FontWeight.Medium)
                  Text(spot.language ? langName(spot.language) : spot.stacked ? '上下对照' : '并排对照')
                    .fontSize(13).fontColor('#9AA6B8')
                  Text(dueLabel(spot, this.today)).fontSize(13)
                    .fontColor((spot.due ?? 0) <= this.today ? '#FFD180' : '#9AA6B8')
                }.alignItems(HorizontalAlign.Start).layoutWeight(1)
              }.layoutWeight(1).onClick(() => { this.start = spot; this.save(spot) })
              Button('移除').fontSize(13).backgroundColor('#30252B').fontColor('#EBA1A1').height(36)
                .onClick(() => { this.toggle(spot) })
            }.width('100%').padding(12).borderRadius(14).backgroundColor('#171B23')
          }
        }, (spot: ReadingSpot) => spotKey(spot) + '/' + (spot.due ?? 0))
      }.width('100%').layoutWeight(1)
      Row({ space: 10 }) {
        Button('复习全部').layoutWeight(1).height(48).fontSize(15)
          .fontColor('#AFC7FF').backgroundColor('#22304F').onClick(() => { this.practice(false) })
        Button('复习到期项 · ' + dueSpots(this.spots, this.today).length)
          .layoutWeight(1.4).height(48).fontSize(15).fontColor('#0E1116').backgroundColor('#7AA2FF')
          .enabled(dueSpots(this.spots, this.today).length > 0).onClick(() => { this.practice(true) })
      }.width('100%')
    }
  }

  @Builder
  private thumbnail(page: Page, width: Length) {
    Stack() {
      if (Object.keys(page.files).length) {
        Image(page.files[Object.keys(page.files)[0]]).width('100%').height('100%').objectFit(ImageFit.Cover)
      } else {
        Text('缺图').fontSize(12).fontColor('#9AA6B8')
      }
    }.width(width).aspectRatio(0.71).borderRadius(9).backgroundColor('#1F2530').clip(true)
  }

  private async changeLayout(layout: string): Promise<void> {
    this.pageLayout = layout
    try {
      this.progress?.putSync('pageLayout', layout)
      await this.progress?.flush()
    } catch {
      this.error = '选页布局仅在本次使用时有效。'
    }
  }

  private openPage(index: number): void {
    const mark: ReadingSpot = { chapter: this.chapterIndex, page: index, panel: -1, language: '', stacked: false }
    this.start = mark
    this.save(mark)
  }

  @Builder
  private layoutButton(layout: string, label: string) {
    Button(label).fontSize(14).height(42).layoutWeight(1).padding({ left: 4, right: 4 })
      .fontColor(this.pageLayout === layout ? '#0E1116' : '#AFC7FF')
      .backgroundColor(this.pageLayout === layout ? '#7AA2FF' : '#22304F')
      .accessibilityText(label + (this.pageLayout === layout ? '，已选中' : ''))
      .onClick(() => { this.changeLayout(layout) })
  }

  @Builder
  private pageControls(noteCount: number) {
    Row({ space: 6 }) {
      this.layoutButton('grid', '网格')
      this.layoutButton('compact', '紧凑')
      this.layoutButton('list', '列表')
      if (noteCount > 0) {
        Button('笔记 ' + noteCount).height(42).layoutWeight(1.4).fontSize(14).padding({ left: 4, right: 4 })
          .fontColor(this.onlyNotes ? '#0E1116' : '#FFD180').backgroundColor(this.onlyNotes ? '#FFD180' : '#302B24')
          .accessibilityText(this.onlyNotes ? '显示全部页面' : '只看有笔记的 ' + noteCount + ' 页')
          .onClick(() => { this.onlyNotes = !this.onlyNotes })
      }
    }.width('100%')
  }

  @Builder
  private pages(chapter: Chapter) {
    this.header(chapter.title, chapter.volume + '  ·  ' + chapter.pages.length + ' 页')
    this.pageControls(pagePositions(chapter, true).length)
    if (this.pageLayout === 'list') {
      List({ space: 8 }) {
        ForEach(pagePositions(chapter, this.onlyNotes), (index: number) => {
          ListItem() {
            Row({ space: 12 }) {
              this.thumbnail(chapter.pages[index], 52)
              Column({ space: 6 }) {
                Text('第 ' + (index + 1) + ' 页').fontSize(16).fontColor('#E8ECF3')
                Text(pageLanguages(chapter, index)).fontSize(13).fontColor('#9AA6B8')
                  .maxLines(2).textOverflow({ overflow: TextOverflow.Ellipsis })
              }.layoutWeight(1).alignItems(HorizontalAlign.Start)
              if (chapter.pages[index].notes.length) {
                Text('笔记 ' + chapter.pages[index].notes.length).fontSize(13).fontColor('#AFC7FF')
              }
            }.width('100%').padding(10).backgroundColor('#171B23').borderRadius(12)
              .accessibilityGroup(true).onClick(() => { this.openPage(index) })
          }
        }, (index: number) => index.toString())
      }.width('100%').layoutWeight(1)
    } else {
      Grid() {
        ForEach(pagePositions(chapter, this.onlyNotes), (index: number) => {
          GridItem() {
            Column({ space: 6 }) {
              this.thumbnail(chapter.pages[index], '100%')
              Text((index + 1) + (chapter.pages[index].notes.length ? ' · 笔记' : ''))
                .fontSize(12).fontColor(chapter.pages[index].notes.length ? '#AFC7FF' : '#9AA6B8')
            }.width('100%').accessibilityGroup(true)
              .accessibilityText('第 ' + (index + 1) + ' 页' + (chapter.pages[index].notes.length ? '，有笔记' : ''))
              .onClick(() => { this.openPage(index) })
          }
        }, (index: number) => index.toString())
      }.columnsTemplate('repeat(' + pageColumns(this.gridWidth, this.pageLayout === 'compact') + ', 1fr)')
        .columnsGap(8).rowsGap(12).width('100%').layoutWeight(1)
        .onAreaChange((_old, area) => { this.gridWidth = Number(area.width) })
    }
  }

  build() {
    Stack() {
      if (this.book && this.start) {
        Reader({
          chapter: this.book.chapters[this.start.chapter],
          start: this.start,
          showingNotes: $showingNotes,
          spots: $spots,
          onExit: () => { this.onBackPress() },
          onProgress: (mark: ReadingSpot) => { this.save(mark) },
          onToggle: (mark: ReadingSpot) => { this.toggle(mark) }
        })
      } else if (this.book && this.practiceQueue.length) {
        Practice({
          book: this.book,
          spots: this.practiceQueue,
          onGrade: (mark: ReadingSpot) => this.saveGrade(mark),
          onExit: () => { this.onBackPress() }
        })
      } else {
        Column({ space: 14 }) {
          if (this.error) {
            Text(this.error + '  ×').fontColor('#F0B45F').fontSize(14).width('100%').padding(10)
              .backgroundColor('#342A20').borderRadius(10).onClick(() => { this.error = '' })
          }
          if (!this.book) {
            this.shelf()
          } else if (this.showingSpots) {
            this.bookmarks(this.book)
          } else if (this.chapterIndex < 0) {
            this.contents(this.book)
          } else {
            this.pages(this.book.chapters[this.chapterIndex])
          }
        }.padding(16).width('100%').height('100%').enabled(!this.busy)
      }
      if (this.busy) {
        Column({ space: 14 }) {
          LoadingProgress().width(36).height(36).color('#7AA2FF')
          Text(this.busy).fontColor('#E8ECF3').fontSize(15)
        }.width('100%').height('100%').justifyContent(FlexAlign.Center).backgroundColor('#D90E1116')
      }
    }.width('100%').height('100%').backgroundColor('#0E1116')
  }
}
