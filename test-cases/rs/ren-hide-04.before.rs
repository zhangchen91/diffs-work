struct Cache {
    count: usize,
}

impl Cache {
    fn add(&mut self) {
        self.count -= 1;
    }
    fn len(&self) -> usize {
        self.count
    }
}
