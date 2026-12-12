function init(app) {
  app.use(cors());
  app.use(json());
  app.use(logger('dev'));
  app.listen(3000);
}
