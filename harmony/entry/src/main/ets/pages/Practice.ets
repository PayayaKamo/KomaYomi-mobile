import { Book, Chapter, Lane, Note, langName } from '../generated/lib/harmonyBook'
import { ReadingSpot, noteLabel, practiceLanes, promptLanguage, spotNotes } from '../store/ReadingSpots'
import { ReviewRound, answerCard, startRound } from '../store/ReviewRound'
import { Artwork } from './Artwork'

// Keep practice navigation independent of the last-read position.
@Component
export struct Practice {
  @Require book: Book = { name: '', pageCount: 0, imageCount: 0, chapters: [] }
  @Require spots: ReadingSpot[] = []
  @Require onGrade: (spot: ReadingSpot) => Promise<boolean> = async () => false
  onExit: () => void = () => {}
  @State round: ReviewRound = startRound([])
  @State previous: number = 0
  @State saving: boolean = false
  @State revealed: boolean = false
  @State landscape: boolean = false
  @State language: string = ''

  aboutToAppear(): void {
    this.round = startRound(this.spots)
  }

  private spot(): ReadingSpot {
    return this.round.cards[this.round.next - this.previous]
  }

  private chapter(): Chapter {
    return this.book.chapters[this.spot().chapter]
  }

  private edition(): string {
    return this.revealed && this.language ? this.language : promptLanguage(this.chapter(), this.spot())
  }

  private notes(): Note[] {
    return spotNotes(this.chapter().pages[this.spot().page], this.spot().panel)
  }

  private hideAnswer(): void {
    this.revealed = false
    this.language = ''
  }

  private async answer(remembered: boolean | null): Promise<void> {
    if (this.saving || this.previous || (remembered !== null && !this.revealed)) return
    this.saving = true
    try {
      const next = await answerCard(this.round, remembered, this.onGrade)
      if (next === this.round) return
      this.hideAnswer()
      this.round = next
    } finally {
      this.saving = false
    }
  }

  @Builder
  private controls() {
    Row({ space: 8 }) {
      if (this.revealed && !this.previous) {
        Button('再练一次').layoutWeight(1.4).fontColor('#FFD180').backgroundColor('#302B24').height(44).fontSize(14)
          .onClick(() => { this.answer(false) })
        Button('记住了').layoutWeight(1.3).fontColor('#0E1116').backgroundColor('#7AA2FF').height(44).fontSize(14)
          .onClick(() => { this.answer(true) })
        Button('跳过').layoutWeight(1).backgroundColor('#283246').height(44).fontSize(14)
          .onClick(() => { this.answer(null) })
      } else {
        Button('上一张').enabled(this.round.next > this.previous).backgroundColor('#283246').height(44).fontSize(14)
          .onClick(() => { this.hideAnswer(); this.previous++ })
        Button(this.revealed ? '收起' : '查看笔记和译文').fontColor('#0E1116').backgroundColor('#7AA2FF')
          .height(44).fontSize(14).layoutWeight(1).padding({ left: 4, right: 4 })
          .onClick(() => { this.revealed = !this.revealed; this.language = '' })
        if (this.previous) {
          Button('下一张').backgroundColor('#283246').height(44).fontSize(14)
            .onClick(() => { this.hideAnswer(); this.previous-- })
        } else {
          Button('跳过').backgroundColor('#283246').height(44).fontSize(14)
            .onClick(() => { this.answer(null) })
        }
      }
    }.width('100%').enabled(!this.saving)
  }

  @Builder
  private summary() {
    Column({ space: 16 }) {
      Text('本轮复习完成').fontWeight(FontWeight.Bold).fontColor('#E8ECF3').fontSize(22)
      Text('记住了 ' + (this.round.next - this.round.missed.length - this.round.skipped) +
        '  ·  再练 ' + this.round.missed.length + '  ·  跳过 ' + this.round.skipped)
        .fontSize(15).fontColor('#AFC7FF').textAlign(TextAlign.Center)
      if (this.round.missed.length) {
        Button('重练未记住的项 · ' + this.round.missed.length).width('100%').height(48)
          .fontColor('#0E1116').backgroundColor('#7AA2FF')
          .onClick(() => { this.round = startRound(this.round.missed) })
      }
      Button('返回书签').width('100%').height(48).backgroundColor('#283246').onClick(() => { this.onExit() })
    }.width('100%').height('100%').padding(16).justifyContent(FlexAlign.Center)
  }

  @Builder
  private artwork() {
    ForEach(practiceLanes(this.chapter(), this.spot(), this.revealed, this.language), (lane: Lane) => {
      Artwork({ lane: lane })
    }, (lane: Lane) => lane.key)
  }

  @Builder
  private solution() {
    Scroll() {
      Row({ space: 8 }) {
        ForEach(this.chapter().languages, (lang: string) => {
          Button(langName(lang)).fontSize(14).height(40)
            .accessibilityText(langName(lang) + (this.edition() === lang ? '，已选中' : ''))
            .backgroundColor(this.edition() === lang ? '#7AA2FF' : '#1F2530')
            .fontColor(this.edition() === lang ? '#0E1116' : '#D5DEEF')
            .enabled(!!this.chapter().pages[this.spot().page].files[lang])
            .onClick(() => { this.language = lang })
        }, (lang: string) => lang)
      }
    }.scrollable(ScrollDirection.Horizontal).scrollBar(BarState.Off).width('100%').height(40)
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
      }.width('100%').layoutWeight(1)
    } else {
      Text('这里还没有笔记').fontSize(14).fontColor('#9AA6B8')
    }
  }

  @Builder
  private card() {
    Column({ space: 12 }) {
      Row({ space: 10 }) {
        Button('‹').width(40).height(40).fontSize(26).backgroundColor('#202836')
          .accessibilityText('返回书签').onClick(() => { this.onExit() })
        Column({ space: 3 }) {
          Text((this.previous ? '回看' : '看图复习') + '  ·  ' +
            (this.round.next - this.previous + 1) + ' / ' + this.round.cards.length)
            .fontColor('#E8ECF3').fontWeight(FontWeight.Bold).fontSize(18)
            .maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis })
          Text(this.chapter().title + ' · 第 ' + (this.spot().page + 1) + ' 页' +
            (this.spot().panel < 0 ? '' : ' · 第 ' + (this.spot().panel + 1) + ' 格'))
            .fontSize(13).fontColor('#9AA6B8').maxLines(1)
        }.layoutWeight(1).alignItems(HorizontalAlign.Start)
        if (this.revealed && !this.previous) {
          Button('收起').height(40).fontSize(14).backgroundColor('#283246')
            .accessibilityText('隐藏译文和笔记').onClick(() => { this.hideAnswer() })
        }
      }.width('100%')
      if (this.revealed && this.landscape) {
        Row({ space: 12 }) {
          this.artwork()
          Column({ space: 8 }) {
            this.solution()
          }.height('100%').layoutWeight(1)
        }.width('100%').layoutWeight(1)
      } else {
        this.artwork()
        if (this.revealed) {
          Column({ space: 8 }) {
            this.solution()
          }.width('100%').height(this.notes().length ? '34%' : 72)
        }
      }
      this.controls()
    }.width('100%').height('100%').padding(12)
      .onAreaChange((_old, area) => {
        this.landscape = Number(area.width) >= 500 && Number(area.width) > Number(area.height)
      })
  }

  build() {
    if (this.round.next < this.round.cards.length) {
      this.card()
    } else {
      this.summary()
    }
  }
}
