const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const filename = path.join(__dirname, '../admin/src/components/UserGrid.tsx');
const source = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
const user = {
  id: 'grid-fixture',
  phone: '+989120000000',
  displayName: 'محمدرضا  حسینی مقدم',
  createdAt: '2026-01-03T12:00:00Z',
  firstSignedInAt: '2026-01-04T16:30:00Z',
};

function loadGrid() {
  let avatarState;
  const jsx = (type, props) => ({ type, props });
  const modules = {
    react: {
      useState(initial) {
        if (avatarState === undefined) avatarState = initial;
        return [avatarState, (value) => { avatarState = value; }];
      },
    },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'lucide-react': { UserRound: 'person-icon' },
    '../format': { localPhone: (value) => value.replace(/^\+98/, '0') },
    './ListControls': { ListDate: 'list-date', SelectionCheckbox: 'selection' },
    './TrashAction': { TrashAction: 'trash-action' },
    './ui': { Empty: 'empty' },
    './UserGrid.css': {},
  };
  const exports = {};
  vm.runInNewContext(source, {
    exports, URL,
    require(id) {
      assert.ok(Object.hasOwn(modules, id), 'Unexpected dependency ' + id);
      return modules[id];
    },
  }, { filename });
  return (record) => walk(exports.UserGrid({ items: [record] }));
}

function walk(node) {
  if (!node || typeof node !== 'object') return [];
  if (Array.isArray(node)) return node.flatMap(walk);
  if (typeof node.type === 'function') return walk(node.type(node.props));
  return [node, ...walk(node.props?.children)];
}

test('avatar uses allowed images without a referrer and replaces failed images with the icon', () => {
  const view = loadGrid();
  const remote = { ...user, profilePhotoUrl: 'https://images.example.test/avatar.jpg' };
  const image = view(remote).find((element) => element.type === 'img');
  assert.equal(image.props.src, remote.profilePhotoUrl);
  assert.equal(image.props.referrerPolicy, 'no-referrer');
  image.props.onError();
  const failed = view(remote);
  assert.equal(failed.some((element) => element.type === 'img'), false);
  assert.equal(failed.some((element) => element.type === 'person-icon'), true);
  const local = '/assets/avatars/profile.webp';
  assert.equal(view({ ...user, profilePhotoUrl: local }).find((element) => element.type === 'img').props.src, local);
});

test('missing and unsafe avatar sources render the icon without requesting an image', () => {
  for (const profilePhotoUrl of [
    undefined, null, '', '//images.example.test/avatar.jpg', 'http://images.example.test/avatar.jpg',
    'https://user:password@images.example.test/avatar.jpg', '/api/profile', '/assets/../profile.jpg', 'data:image/jpeg,fixture',
  ]) {
    const tree = loadGrid()({ ...user, profilePhotoUrl });
    assert.equal(tree.some((element) => element.type === 'img'), false, String(profilePhotoUrl));
    assert.equal(tree.some((element) => element.type === 'person-icon'), true);
  }
});

test('cards keep the full saved name and show the recorded sign-in date without substituting creation time', () => {
  const view = loadGrid();
  const recorded = view(user);
  assert.equal(recorded.find((element) => element.type === 'h2').props.children, user.displayName);
  assert.equal(recorded.find((element) => element.type === 'dt').props.children, 'اولین ورود ثبت‌شده');
  assert.equal(recorded.find((element) => element.type === 'list-date').props.value, user.firstSignedInAt);
  for (const firstSignedInAt of [undefined, null, 'invalid']) {
    const unknown = view({ ...user, firstSignedInAt });
    assert.equal(unknown.some((element) => element.type === 'list-date'), false);
    assert.equal(unknown.find((element) => element.props.className === 'user-grid-login-missing').props.children, 'ثبت نشده');
  }
});

test('the card itself links to the user profile', () => {
  const tree = loadGrid()(user);
  const profileLink = tree.find((element) => element.type === 'a');
  assert.equal(profileLink.props.href, '#users/grid-fixture');
  assert.ok(walk(profileLink).some((element) => element.type === 'h2' && element.props.children === user.displayName));
});
