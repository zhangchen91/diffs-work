function init(app) {
  middleware(app);
  app.listen(3000);
}

function middleware(app) {
  app.use(logger('dev'));
  app.use(json());
  app.use(cors());
}
