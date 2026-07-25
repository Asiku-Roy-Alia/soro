"use strict";

const { createServer } = require("node:http");
const { parse } = require("node:url");
const next = require("next");

// Passenger intercepts listen() and hands the app its own socket. PORT may be
// a Unix socket path rather than a number, so it is passed through untouched:
// parsing it to an integer yields NaN, and the app then binds a random port
// that LiteSpeed cannot reach — which looks exactly like a 404 from the site.
const listenTarget = process.env.PORT || 3000;
const app = next({ dev: false });
const handle = app.getRequestHandler();

app
  .prepare()
  .then(() => {
    createServer((request, response) => {
      handle(request, response, parse(request.url, true)).catch((error) => {
        console.error("Request failed", error);
        if (!response.headersSent) response.statusCode = 500;
        response.end("Internal server error");
      });
    })
      .once("error", (error) => {
        console.error("Server failed", error);
        process.exit(1);
      })
      .listen(listenTarget);
  })
  .catch((error) => {
    console.error("Next.js failed to start", error);
    process.exit(1);
  });
