import {
  lua,
  lauxlib,
  lualib,
  to_luastring as str,
  to_jsstring as js,
} from "fengari";
self.runLua = (code, read, write) => {
  const L = lauxlib.luaL_newstate();
  lualib.luaL_openlibs(L);
  function bind(name, fn) {
    lua.lua_pushjsfunction(L, fn);
    lua.lua_setglobal(L, str(name));
  }
  bind("input", () => {
    const line = read();
    if (line == null) lua.lua_pushnil(L);
    else lua.lua_pushstring(L, str(line));
    return 1;
  });
  bind("print", () => {
    const fields = [];
    for (let i = 1, n = lua.lua_gettop(L); i <= n; i++) {
      fields.push(js(lauxlib.luaL_tolstring(L, i)));
      lua.lua_pop(L, 1);
    }
    write(fields.join("\t"));
    return 0;
  });
  const exec = (s) => {
    if (lauxlib.luaL_dostring(L, str(s)))
      throw Error(js(lua.lua_tostring(L, -1)));
  };
  exec(
    'io = {read = function(f) local s=input(); if f=="*n" or f=="n" then return tonumber(s) end; return s end}',
  );
  exec(code);
};
