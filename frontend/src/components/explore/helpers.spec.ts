import { describe, expect, it } from 'vitest'
import { readFilters, toPeopleQuery, writeQuery } from './helpers'

describe('explore helpers', () => {
  it('readFilters 只保留非空條件，並取陣列的第一個值', () => {
    expect(readFilters({ course: '經濟學', skill: '', topic: ['language', 'skill'], page: '2' })).toEqual({
      course: '經濟學',
      topic: 'language',
    })
  })

  it('writeQuery 略過空值', () => {
    expect(writeQuery({ course: '經濟學', skill: '', mode: 'online' })).toEqual({
      course: '經濟學',
      mode: 'online',
    })
  })

  it('toPeopleQuery 預設 sort=match，newest 則照傳', () => {
    expect(toPeopleQuery({}, 1, 12)).toEqual(expect.objectContaining({ sort: 'match', page: 1, page_size: 12 }))
    expect(toPeopleQuery({ sort: 'newest' }, 2, 12)).toEqual(expect.objectContaining({ sort: 'newest', page: 2 }))
  })
})
