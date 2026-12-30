import { describe, expect, it } from '@ohos/hypium'
import { Book, buildBook, laneCrop, pageLanes, readBookmark, stepPanel } from '../main/ets/generated/lib/harmonyBook'
import {
  ReadingSpot, dueLabel, dueSpots, noteLabel, practiceLanes, promptLanguage, rateSpot, readPosition, readSpots,
  reviewDay, spotNotes, toggleSpot
} from '../main/ets/store/ReadingSpots'
import { answerCard, startRound } from '../main/ets/store/ReviewRound'
import { pageColumns, pageLanguages, pagePositions } from '../main/ets/store/PageBrowser'

// Synthetic packed project. Run the exact TypeScript sources staged for the HAP in Ark.
function fixture(): Book {
  const manifest = `{
    "schemaVersion": 2, "storageMode": "packaged",
    "inventory": {
      "volumes": [{"volume":"卷一","chapters":[{"chapter":"01","pages":4}]}],
      "images": [
        {"volume":"卷一","chapter":"01","lang":"ja","name":"ja.png","pageIndex":3,"asset":"assets/a.png"},
        {"volume":"卷一","chapter":"01","lang":"zh","name":"zh.png","pageIndex":3,"asset":"assets/b.png"},
        {"volume":"卷一","chapter":"01","lang":"ja","name":"ja.png","pageIndex":0,"asset":"assets/a.png"}
      ]
    }
  }`
  const config = `{
    "langOrder":["zh","ja"],
    "volumes":{"卷一":{"chapters":{"01":{"order":[3,2,1,0],"excluded":[1]}}}}
  }`
  const pages: Record<string, string> = {
    'pages/卷一/01/3.json': `{
      "schemaVersion":4,
      "panels":[{"id":"p","rect":{"x":0.5,"y":0,"w":0.5,"h":0.25}}],
      "notes":[{"id":"n","text":"単語","scope":"panel","panelId":"p","anchor":{"lang":"ja","x":0.75,"y":0.125}}]
    }`,
    'pages/卷一/01/0.json': '{"panels":[{"id":"q","rect":{"x":0,"y":0,"w":1,"h":1}}]}'
  }
  const assets: Record<string, string> = {
    'assets/a.png': 'file://app/a.png',
    'assets/b.png': 'file://app/b.png'
  }
  return buildBook(manifest, config, pages, assets, '测试工程')
}

export default function testsuite(): void {
  describe('KomaYomiReader', () => {
    it('ordersTranslatedPages', 0, () => {
      const book = fixture()
      const chapter = book.chapters[0]
      expect(book.name).assertEqual('测试工程')
      expect(book.pageCount).assertEqual(3)
      expect(chapter.pages[0].index).assertEqual(3)
      expect(chapter.languages.join(',')).assertEqual('zh,ja')
      expect(pageLanes(chapter, 2, -1, '')[1].uri).assertEqual('file://app/a.png')
    })

    it('adaptsPageDensityToTheAvailableWidth', 0, () => {
      expect(pageColumns(1, false)).assertEqual(1)
      expect(pageColumns(288, false)).assertEqual(2)
      expect(pageColumns(288, true)).assertEqual(3)
      expect(pageColumns(360, false)).assertEqual(3)
      expect(pageColumns(360, true)).assertEqual(4)
      expect(pageColumns(1024, false)).assertEqual(6)
      expect(pageColumns(1024, true)).assertEqual(10)
    })

    it('keepsChapterPositionsWhenFilteringAndShowsOnlyAvailableLanguages', 0, () => {
      const chapter = fixture().chapters[0]
      chapter.pages[2].notes = chapter.pages[0].notes
      expect(pagePositions(chapter, false).join(',')).assertEqual('0,1,2')
      expect(pagePositions(chapter, true).join(',')).assertEqual('0,2')
      expect(pageLanguages(chapter, 0)).assertEqual('中文 · 日本語')
      expect(pageLanguages(chapter, 1)).assertEqual('缺图')
      expect(pageLanguages(chapter, 2)).assertEqual('日本語')
    })

    it('navigatesAcrossMissingPanels', 0, () => {
      const chapter = fixture().chapters[0]
      expect(stepPanel(chapter, 0, 0, 1)?.page).assertEqual(2)
      expect(stepPanel(chapter, 2, 0, -1)?.page).assertEqual(0)
      expect(stepPanel(chapter, 2, 0, 1)).assertNull()
    })

    it('keepsPinsAlignedOnResize', 0, () => {
      const lanes = pageLanes(fixture().chapters[0], 0, 0, '')
      expect(lanes[0].pins.length).assertEqual(0)
      expect(lanes[1].pins[0].u).assertEqual(0.5)
      expect(lanes[1].pins[0].v).assertEqual(0.5)
      expect(laneCrop(lanes[1], 160, 320, 0.5).x).assertEqual(-160)
      expect(laneCrop(lanes[1], 320, 160, 0.5).height).assertEqual(160)
    })

    it('validatesBookmarks', 0, () => {
      const book = fixture()
      const mark = readBookmark(book, '{"chapter":0,"page":0,"panel":0,"language":"ja"}')
      expect(mark?.language).assertEqual('ja')
      expect(mark?.panel).assertEqual(0)
      expect(readBookmark(book, '{"chapter":0,"page":4}')).assertUndefined()
    })

    it('separatesPageAndPanelSpots', 0, () => {
      const page: ReadingSpot = { chapter: 0, page: 0, panel: -1, language: '', stacked: true }
      const panel: ReadingSpot = { chapter: 0, page: 0, panel: 0, language: 'ja', stacked: false }
      const original = toggleSpot([], page)
      const both = toggleSpot(original, panel)
      expect(original.length).assertEqual(1)
      expect(both.length).assertEqual(2)
      expect(both[0].panel).assertEqual(0)
      const after = toggleSpot(both, { chapter: 0, page: 0, panel: 0, language: 'zh', stacked: true })
      expect(after.length).assertEqual(1)
      expect(after[0].panel).assertEqual(-1)
    })

    it('restoresLayoutAndSkipsBrokenOrDuplicateSpots', 0, () => {
      const book = fixture()
      const stacked = '{"chapter":0,"page":0,"panel":0,"language":"","stacked":true}'
      const old = '{"chapter":0,"page":2,"panel":-1,"language":"ja"}'
      const values = [stacked, '{', '{"chapter":0,"page":8}', old, stacked]
      const marks = readSpots(book, values)
      expect(marks.length).assertEqual(2)
      expect(marks[0].stacked).assertTrue()
      expect(marks[0].panel).assertEqual(0)
      expect(marks[1].language).assertEqual('ja')
      expect(readPosition(book, old)?.stacked).assertFalse()
      expect(readPosition(book, 'null')).assertUndefined()
    })

    it('restoresRatedBookmarksAndRepairsInvalidSchedules', 0, () => {
      const book = fixture()
      const rated: ReadingSpot = {
        chapter: 0, page: 0, panel: 0, language: 'ja', stacked: true, step: 3, due: 20100
      }
      const data = [
        JSON.stringify(rated),
        '{"chapter":0,"page":0,"panel":-1,"language":""}',
        '{"chapter":0,"page":2,"panel":0,"language":"ja","step":9,"due":99999}',
        '{"chapter":0,"page":2,"panel":-1,"language":"ja","step":1,"due":100000000}'
      ]
      const marks = readSpots(book, data)
      expect(marks.length).assertEqual(4)
      expect(marks[0].step).assertEqual(3)
      expect(marks[0].due).assertEqual(20100)
      expect(marks[0].stacked).assertTrue()
      expect(dueSpots(marks, 20099).length).assertEqual(3)
      expect(dueSpots(marks, 20100).length).assertEqual(4)
      expect(readPosition(book, data[0])?.due).assertUndefined()
    })

    it('reviewsByLocalCalendarDay', 0, () => {
      const today = reviewDay(new Date(2028, 1, 28, 23, 59))
      const tomorrow = reviewDay(new Date(2028, 1, 29, 0, 1))
      expect(tomorrow - today).assertEqual(1)
      const mark: ReadingSpot = { chapter: 0, page: 0, panel: 0, language: 'ja', stacked: false }
      const next = rateSpot(mark, true, today)
      expect(dueLabel(next, today)).assertEqual('下次 2028-02-29')
      expect(dueLabel(next, tomorrow)).assertEqual('待复习')
    })

    it('capsIntervalsAndLeavesEarlySuccessAlone', 0, () => {
      let day: number = 20000
      let mark: ReadingSpot = { chapter: 0, page: 0, panel: 0, language: 'zh', stacked: true }
      for (const interval of [1, 3, 7, 14, 30, 30]) {
        mark = rateSpot(mark, true, day)
        day += interval
        expect(mark.due).assertEqual(day)
        const early = rateSpot(mark, true, day - 1)
        expect(early.step).assertEqual(mark.step)
        expect(early.due).assertEqual(day)
      }
      expect(mark.step).assertEqual(5)
      const missed = rateSpot(mark, false, day - 1)
      expect(missed.step).assertEqual(0)
      expect(missed.due).assertEqual(day - 1)
      expect(missed.language).assertEqual('zh')
      expect(missed.stacked).assertTrue()
    })

    it('keepsTheCurrentCardOnWriteFailure', 0, async () => {
      const mark: ReadingSpot = { chapter: 0, page: 0, panel: -1, language: '', stacked: false }
      const round = startRound([mark])
      const failed = await answerCard(round, false, async () => false, 20000)
      expect(failed.next).assertEqual(0)
      expect(failed.missed.length).assertEqual(0)
      expect(mark.due).assertUndefined()
    })

    it('retriesOnlyMissedCardsWithResetIntervals', 0, async () => {
      const cards = readSpots(fixture(), [
        '{"chapter":0,"page":0,"panel":0,"step":3,"due":19999}',
        '{"chapter":0,"page":0,"panel":-1}',
        '{"chapter":0,"page":2,"panel":0}'
      ])
      const saved: ReadingSpot[] = []
      const save = async (spot: ReadingSpot): Promise<boolean> => {
        saved.push(spot)
        return true
      }
      const start = startRound(cards)
      const first = await answerCard(start, false, save, 20000)
      const second = await answerCard(first, null, save, 20000)
      const done = await answerCard(second, true, save, 20000)
      expect(start.next).assertEqual(0)
      expect(done.next).assertEqual(3)
      expect(done.skipped).assertEqual(1)
      expect(saved.length).assertEqual(2)
      expect(done.missed.length).assertEqual(1)
      expect(done.missed[0].step).assertEqual(0)
      expect(cards[0].step).assertEqual(3)
      const retry = await answerCard(startRound(done.missed), true, save, 20000)
      expect(retry.next).assertEqual(1)
      expect(retry.missed.length).assertEqual(0)
      expect(retry.skipped).assertEqual(0)
      expect(saved[2].due).assertEqual(20001)
    })

    it('concealsTranslationsAndPinsWhenShowingAPrompt', 0, () => {
      const chapter = fixture().chapters[0]
      const mark: ReadingSpot = { chapter: 0, page: 0, panel: 0, language: 'ja', stacked: false }
      const prompt = practiceLanes(chapter, mark, false, 'zh')
      expect(prompt.length).assertEqual(1)
      expect(prompt[0].label).assertEqual('日本語')
      expect(prompt[0].pins.length).assertEqual(0)
      expect(practiceLanes(chapter, mark, true, 'zh')[0].label).assertEqual('中文')
      expect(practiceLanes(chapter, mark, true, 'missing')[0].label).assertEqual('日本語')
      expect(pageLanes(chapter, 0, 0, 'ja')[0].pins.length).assertEqual(1)
    })

    it('choosesAvailableEditionAndFiltersPracticeNotes', 0, () => {
      const chapter = fixture().chapters[0]
      const mark: ReadingSpot = { chapter: 0, page: 0, panel: 0, language: '', stacked: true }
      expect(promptLanguage(chapter, mark)).assertEqual('zh')
      mark.language = 'ja'
      expect(promptLanguage(chapter, mark)).assertEqual('ja')
      mark.page = 2
      mark.language = 'zh'
      expect(promptLanguage(chapter, mark)).assertEqual('ja')
      const page = chapter.pages[0]
      expect(spotNotes(page, 0)[0].text).assertEqual('単語')
      expect(noteLabel(page, page.notes[0])).assertEqual('第 1 格  ·  背景知识')
      page.notes[0].panelId = 'different-panel'
      expect(spotNotes(page, 0).length).assertEqual(0)
      expect(spotNotes(page, -1).length).assertEqual(1)
    })
  })
}
