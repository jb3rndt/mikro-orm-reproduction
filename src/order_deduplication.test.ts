import { defineEntity, MikroORM, p } from '@mikro-orm/sqlite';

const Book = defineEntity({ name: 'Book', properties: { id: p.integer().primary(), title: p.string() } });
const Author = defineEntity({
  name: 'Author', properties: {
    id: p.integer().primary(), name: p.string(),
    books: () => p.manyToMany(Book).pivotTable('author_books').fixedOrder(true).fixedOrderColumn('sort_order').joinColumn('author_id').inverseJoinColumn('book_id'),
  }
});

let orm: MikroORM;

beforeAll(async () => {
  orm = await MikroORM.init({ entities: [Author, Book], dbName: ':memory:', debug: true });
  const conn = orm.em.getConnection();

  // Schema is created by an external system (e.g. CMS)
  await conn.execute(`create table book (id int primary key, title text not null)`);
  await conn.execute(`create table author (id int primary key, name text not null)`);
  await conn.execute(`
    create table author_books (
      author_id int not null,
      book_id int not null,
      sort_order int not null,
      primary key (author_id, book_id)
    )
  `);

  // Seed the pivot with a shared book (id=1) under two authors (id=1,2)
  await conn.execute(`insert into book (id, title) values (1, 'Shared'), (2, 'B2'), (3, 'B3')`);
  await conn.execute(`insert into author (id, name) values (1, 'A1'), (2, 'A2')`);
  await conn.execute(`
    insert into author_books (author_id, book_id, sort_order) values
      (1, 1, 10), (1, 2, 11),
      (2, 1, 10), (2, 3, 12)
  `);
});

afterAll(async () => {
  await orm.close(true);
});

test('fixedOrderColumn must not dedupe children shared across parents', async () => {
  const authors = await orm.em.fork().find(Author, {}, { populate: ['books'], orderBy: { id: 'asc' } });
  const collections = authors.map(a => a.books.getItems().map(b => b.id));

  // Fails because book 1 is missing from the second collection
  expect(collections).toEqual([
    [1, 2],
    [1, 3],
  ]);
});
