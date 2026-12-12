import dedent from 'dedent'

export const TABLE_MARKDOWN = dedent`
  | Name | Kind | Price |
  | :--- | :---: | ---: |
  | Apple | Fruit | 1.20 |
  | Carrot | Vegetable | 0.80 |
  | A long cell that wraps onto more lines | Other | 12.00 |
`

export const PARAGRAPH_MARKDOWN =
  'Meowdown is a hybrid live-preview Markdown editor. It keeps **bold**, *italic*, `code`, ~~strike~~, ==highlight==, [links](https://example.com) and [[wikilinks]] readable while you write.'

export const BLOCKQUOTE_MARKDOWN =
  '> A blockquote that is long enough to wrap onto a second line on a narrow screen.'

export interface Scenario {
  name: string
  markdown: string
}

/// keep-sorted { "keys": ["name"] }
export const SCENARIOS: Scenario[] = [
  {
    name: 'blockquote',
    markdown: BLOCKQUOTE_MARKDOWN,
  },
  {
    name: 'empty-bullets',
    markdown: dedent`
      - First
      -
      -
      - Last
    `,
  },
  {
    name: 'empty-headings',
    markdown: dedent`
      Before

      #

      Between

      ###

      After
    `,
  },
  {
    name: 'empty-nested-bullets',
    markdown: dedent`
      - Parent
        - First
        -
        - Last
      - Next
    `,
  },
  {
    name: 'empty-paragraphs',
    markdown: 'First\n\nSecond\n\n\nThird\n\n\n\nFourth',
  },
  {
    name: 'headings',
    markdown: dedent`
      # Heading 1

      ## Heading 2

      ### Heading 3

      #### Heading 4

      ##### Heading 5

      ###### Heading 6
    `,
  },
  {
    name: 'list-mixed',
    markdown: dedent`
      - Bullet
        1. Ordered inside a bullet
           - [ ] Task inside an ordered item
        2. Second ordered

          A paragraph inside a list item.
      - Bullet with a code block

        \`\`\`
        plain code
        \`\`\`
    `,
  },
  {
    name: 'list',
    markdown: dedent`
      - Bullet item
      - A bullet item that is long enough to wrap onto a second line on a narrow screen
        - Nested bullet
          - Deeper bullet

      1. First
      2. Second
         1. Nested ordered
         2. Another nested ordered
      3. Third
    `,
  },
  {
    name: 'paragraph',
    markdown: PARAGRAPH_MARKDOWN,
  },
  {
    name: 'table',
    markdown: TABLE_MARKDOWN,
  },
  {
    name: 'task-list',
    markdown: dedent`
      - [ ] Open task
      - [x] Done task
        - [ ] Nested open task
        - [x] Nested done task
      - [ ] A task that is long enough to wrap onto a second line on a narrow screen
    `,
  },
]
