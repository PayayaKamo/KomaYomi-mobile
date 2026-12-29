import { Book, Chapter, Lane, Note, langName, pageLanes } from '../generated/lib/harmonyBook'
import { ReadingSpot, noteLabel, promptLanguage, spotKey, spotNotes } from '../store/ReadingSpots'
import { Artwork } from './Artwork'

// Keep practice navigation independent of the last-read position.
@Component
export struct Practice {
  @Require book: Book = { name: '', pageCount: 0, imageCount: 0, chapters: [] }
  @Require spots: ReadingSpot[] = []
  onExit: () => void = () => {}
  @State index: number = 0
  @State revealed: boolean = false
  @State language: string = ''

  private spot(): ReadingSpot {
    return this.spots[this.index]
  }

  private chapter(): Chapter {
    return this.book.chapters[this.spot().chapter]
  }

  private edition(): string {
    return this.language || promptLanguage(this.chapter(), this.spot())
  }

  private lanes(): Lane[] {
    const lanes = pageLanes(this.chapter(), this.spot().page, this.spot().panel, this.edition())
    // Practice uses its own note list. A lane key alone is only unique within one chapter.
    for (const lane of lanes) {
      lane.pins = []
      lane.key = spotKey(this.spot()) + lane.key
    }
    return lanes
  }

  private notes(): Note[] {
    return spotNotes(this.chapter().pages[this.spot().page], this.spot().panel)
  }

  private step(delta: number): void {
    if (this.index + delta >= this.spots.length) {
      this.onExit()
      return
    }
    this.revealed = false
    this.language = ''
    this.index += delta
  }

  build() {
    Column({ space: 12 }) {
      Row({ space: 10 }) {
        Button('‹').width(40).height(40).fontSize(26).backgroundColor('#202836')
          .accessibilityText('返回书签').onClick(() => { this.onExit() })
        Column({ space: 3 }) {
          Text('看图复习  ·  ' + (this.index + 1) + ' / ' + this.spots.length)
            .fontColor('#E8ECF3').fontWeight(FontWeight.Bold).fontSize(18)
          Text(this.chapter().title + ' · 第 ' + (this.spot().page + 1) + ' 页' +
            (this.spot().panel < 0 ? '' : ' · 第 ' + (this.spot().panel + 1) + ' 格'))
            .fontSize(13).fontColor('#9AA6B8').maxLines(1)
        }.layoutWeight(1).alignItems(HorizontalAlign.Start)
      }.width('100%')
      ForEach(this.lanes(), (lane: Lane) => {
        Artwork({ lane: lane })
      }, (lane: Lane) => lane.key)
      if (this.revealed) {
        Scroll() {
          Row({ space: 8 }) {
            ForEach(this.chapter().languages, (lang: string) => {
              Button(langName(lang)).fontSize(14).height(36)
                .backgroundColor(this.edition() === lang ? '#7AA2FF' : '#1F2530')
                .fontColor(this.edition() === lang ? '#0E1116' : '#D5DEEF')
                .enabled(!!this.chapter().pages[this.spot().page].files[lang])
                .onClick(() => { this.language = lang })
            }, (lang: string) => lang)
          }
        }.scrollable(ScrollDirection.Horizontal).scrollBar(BarState.Off).width('100%')
        if (this.notes().length) {
          List({ space: 8 }) {
            ForEach(this.notes(), (note: Note) => {
              ListItem() {
                Column({ space: 6 }) {
                  Text(noteLabel(this.chapter().pages[this.spot().page], note)).fontSize(13).fontColor('#AFC7FF')
                  Text(note.text).fontSize(16).lineHeight(24).fontColor('#E8ECF3').copyOption(CopyOptions.LocalDevice)
                }.width('100%').alignItems(HorizontalAlign.Start).backgroundColor('#171B23').padding(12).borderRadius(12)
              }
            }, (note: Note) => note.id)
          }.width('100%').height('26%')
        } else {
          Text('这里还没有笔记').fontSize(14).fontColor('#9AA6B8')
        }
      }
      Row({ space: 8 }) {
        Button('上一张').enabled(this.index > 0).backgroundColor('#283246').height(44).fontSize(14)
          .onClick(() => { this.step(-1) })
        Button(this.revealed ? '收起' : '查看笔记和译文').fontColor('#0E1116').backgroundColor('#7AA2FF')
          .height(44).fontSize(14).layoutWeight(1).onClick(() => { this.revealed = !this.revealed; this.language = '' })
        Button(this.index === this.spots.length - 1 ? '完成' : '下一张').backgroundColor('#283246')
          .height(44).fontSize(14).onClick(() => { this.step(1) })
      }.width('100%')
    }.width('100%').height('100%').padding(12)
  }
}
