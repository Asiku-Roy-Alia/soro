"use strict";

const { createServer } = require("node:http");
const { parse } = require("node:url");
const next = require("next");

const hostname = "127.0.0.1";
const port = Number.parseInt(process.env.PORT || "3000", 10);
const app = next({ dev: false, hostname, port });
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
      .listen(port, hostname);
  })
  .catch((error) => {
    console.error("Next.js failed to start", error);
    process.exit(1);
  });
